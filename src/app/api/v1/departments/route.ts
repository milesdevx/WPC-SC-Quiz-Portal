import { NextResponse } from "next/server";
import { z } from "zod";
import { isStructureEnabledForCampus } from "@/lib/academic-structure-server";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  campusPrismaFilter,
  canAccessAcademicScope,
  divisionPrismaFilter,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createDeptSchema = z.object({
  divisionId: z.string().uuid("Select an academic division").optional().or(z.literal("")),
  campusId: z.string().uuid().optional().or(z.literal("")),
  code: z.string().trim().min(2).max(24).toUpperCase().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(140),
  nameAm: z.string().trim().max(140).optional().or(z.literal("")),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a valid 6-digit hex color")
    .default("#1b528c"),
});

async function generateUniqueDepartmentCode(
  name: string,
  divisionCode: string | null,
): Promise<string> {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const acronym =
    words.length >= 2
      ? words
          .map((w) => w[0] ?? "")
          .join("")
          .slice(0, 6)
      : (words[0] ?? "DEPT").slice(0, 6);
  const base = divisionCode === "DEGREE" ? `DEG-${acronym}` : acronym;

  const firstCheck = await db.department.findUnique({ where: { code: base } });
  if (!firstCheck) return base;

  for (let i = 2; i <= 999; i++) {
    const candidate = `${base.slice(0, 20)}-${i}`;
    const taken = await db.department.findUnique({ where: { code: candidate } });
    if (!taken) return candidate;
  }
  return `${base.slice(0, 15)}-${Date.now().toString().slice(-6)}`;
}

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const campusId = searchParams.get("campusId")?.trim() || null;

  const where = {
    archivedAt: null,
    ...divisionPrismaFilter(auth.session.user, divisionId),
    ...campusPrismaFilter(auth.session.user, campusId),
    ...(auth.session.user.role === "DEPT_HEAD"
      ? { id: auth.session.user.departmentId ?? "00000000-0000-0000-0000-000000000000" }
      : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const departments = await db.department.findMany({
    where,
    orderBy: [{ division: { code: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      colorHex: true,
      divisionId: true,
      campusId: true,
      division: { select: { id: true, code: true, shortName: true } },
      campus: { select: { id: true, code: true, name: true } },
      createdAt: true,
      _count: { select: { courses: true, programs: true, users: true } },
    },
  });

  return NextResponse.json({ items: departments });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = createDeptSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  let targetDivisionId = parsed.data.divisionId || auth.session.user.divisionId || null;
  let targetCampusId = parsed.data.campusId || auth.session.user.campusId || null;

  if (!targetDivisionId) {
    const tvet = await db.academicDivision.findUnique({
      where: { code: "DIPLOMA" },
      select: { id: true },
    });
    targetDivisionId = tvet?.id ?? null;
  }

  if (!targetCampusId && targetDivisionId) {
    const defaultOffering = await db.campusAcademicDivision.findFirst({
      where: { divisionId: targetDivisionId, isEnabled: true },
      orderBy: { campus: { code: "asc" } },
      select: { campusId: true },
    });
    if (defaultOffering) {
      targetCampusId = defaultOffering.campusId;
    } else {
      const defaultCampus = await db.campus.findFirst({
        where: { divisionId: targetDivisionId, archivedAt: null },
        select: { id: true },
      });
      targetCampusId = defaultCampus?.id ?? null;
    }
  }

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: targetCampusId,
      divisionId: targetDivisionId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot create departments outside your assigned campus and academic structure.",
    );
  }

  if (targetCampusId && targetDivisionId) {
    const enabled = await isStructureEnabledForCampus(targetCampusId, targetDivisionId);
    if (!enabled) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected academic structure is not enabled for this campus.",
      );
    }
  }

  // Prevent duplicate departments (same name on the same campus + academic structure)
  const existingByName = await db.department.findFirst({
    where: {
      campusId: targetCampusId,
      divisionId: targetDivisionId,
      name: { equals: parsed.data.name, mode: "insensitive" },
    },
    select: { id: true, code: true, name: true, archivedAt: true },
  });

  if (existingByName && !existingByName.archivedAt) {
    return apiError(
      409,
      "CONFLICT",
      `Department "${existingByName.name}" (${existingByName.code}) already exists on this campus and academic structure.`,
    );
  }

  if (existingByName?.archivedAt) {
    const restored = await db.department.update({
      where: { id: existingByName.id },
      data: {
        archivedAt: null,
        name: parsed.data.name,
        nameAm: parsed.data.nameAm || null,
        colorHex: parsed.data.colorHex,
      },
      select: {
        id: true,
        code: true,
        name: true,
        nameAm: true,
        colorHex: true,
        divisionId: true,
        campusId: true,
        division: { select: { id: true, code: true, shortName: true } },
        campus: { select: { id: true, code: true, name: true } },
      },
    });
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "DEPARTMENT_RESTORED",
      entityType: "Department",
      entityId: restored.id,
      metaJson: {
        code: restored.code,
        name: restored.name,
        divisionId: restored.divisionId,
        campusId: restored.campusId,
      },
      request,
    });
    return NextResponse.json({ item: restored }, { status: 200 });
  }

  let resolvedCode = parsed.data.code?.trim().toUpperCase() || "";
  if (resolvedCode) {
    const exists = await db.department.findUnique({ where: { code: resolvedCode } });
    if (exists) {
      return apiError(409, "CONFLICT", "A department with this code already exists.");
    }
  } else {
    const div = targetDivisionId
      ? await db.academicDivision.findUnique({
          where: { id: targetDivisionId },
          select: { code: true },
        })
      : null;
    resolvedCode = await generateUniqueDepartmentCode(parsed.data.name, div?.code ?? null);
  }

  const created = await db.department.create({
    data: {
      divisionId: targetDivisionId,
      campusId: targetCampusId,
      code: resolvedCode,
      name: parsed.data.name,
      nameAm: parsed.data.nameAm || null,
      colorHex: parsed.data.colorHex,
    },
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      colorHex: true,
      divisionId: true,
      campusId: true,
      division: { select: { id: true, code: true, shortName: true } },
      campus: { select: { id: true, code: true, name: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "DEPARTMENT_CREATED",
    entityType: "Department",
    entityId: created.id,
    metaJson: {
      code: created.code,
      name: created.name,
      divisionId: created.divisionId,
      campusId: created.campusId,
    },
    request,
  });

  return NextResponse.json({ item: created }, { status: 201 });
}
