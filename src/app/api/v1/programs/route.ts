import { NextResponse } from "next/server";
import { z } from "zod";
import { getStructureLabels } from "@/lib/academic-structure";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  campusPrismaFilter,
  canAccessAcademicScope,
  divisionPrismaFilter,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createProgramSchema = z.object({
  departmentId: z.string().uuid("Select a department"),
  campusId: z.string().uuid().optional().or(z.literal("")),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  nameAm: z.string().trim().max(160).optional().or(z.literal("")),
  maxLevelRank: z.coerce.number().int().min(1).max(5).optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const campusId = searchParams.get("campusId")?.trim() || null;
  const departmentId = searchParams.get("departmentId")?.trim() || null;

  const items = await db.program.findMany({
    where: {
      archivedAt: null,
      ...divisionPrismaFilter(auth.session.user, divisionId),
      ...campusPrismaFilter(auth.session.user, campusId),
      ...(departmentId ? { departmentId } : {}),
      ...(auth.session.user.role === "DEPT_HEAD"
        ? {
            departmentId: auth.session.user.departmentId ?? "00000000-0000-0000-0000-000000000000",
          }
        : {}),
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
      division: { select: { id: true, code: true, shortName: true } },
      campus: { select: { id: true, code: true, name: true } },
      department: { select: { name: true, code: true } },
      levels: {
        where: { archivedAt: null },
        orderBy: { rank: "asc" },
        select: { id: true, name: true, rank: true, kind: true },
      },
    },
  });

  return NextResponse.json({ items });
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
  const parsed = createProgramSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const dept = await db.department.findUnique({
    where: { id: parsed.data.departmentId },
    select: {
      id: true,
      divisionId: true,
      campusId: true,
      division: { select: { code: true } },
    },
  });
  if (!dept) return apiError(404, "NOT_FOUND", "Department not found.");

  const resolvedCampusId = parsed.data.campusId || dept.campusId || null;
  if (dept.campusId && resolvedCampusId && dept.campusId !== resolvedCampusId) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected campus does not match the department's campus.",
    );
  }

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: resolvedCampusId,
      divisionId: dept.divisionId,
      departmentId: dept.id,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot create programs outside your assigned campus and academic structure.",
    );
  }

  const existing = await db.program.findUnique({ where: { code: parsed.data.code } });
  if (existing) return apiError(409, "CONFLICT", "A program with this code already exists.");

  const labels = getStructureLabels(dept.division?.code);
  const maxRank = parsed.data.maxLevelRank;

  const item = await db.$transaction(async (tx) => {
    const created = await tx.program.create({
      data: {
        divisionId: dept.divisionId,
        campusId: resolvedCampusId,
        departmentId: parsed.data.departmentId,
        code: parsed.data.code,
        name: parsed.data.name,
        nameAm: parsed.data.nameAm || null,
      },
      select: {
        id: true,
        code: true,
        name: true,
        nameAm: true,
        divisionId: true,
        campusId: true,
        departmentId: true,
        division: { select: { id: true, code: true, shortName: true } },
        campus: { select: { id: true, code: true, name: true } },
        department: { select: { name: true, code: true } },
      },
    });

    if (maxRank) {
      for (const lvl of labels.defaultLevels.filter((l) => l.rank <= maxRank)) {
        await tx.level.create({
          data: {
            programId: created.id,
            rank: lvl.rank,
            name: lvl.name,
            kind: labels.progressionKind,
          },
        });
      }
    }

    return created;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "PROGRAM_CREATED",
    entityType: "Program",
    entityId: item.id,
    metaJson: {
      code: item.code,
      campusId: item.campusId,
      divisionId: item.divisionId,
      departmentId: item.departmentId,
      maxLevelRank: maxRank ?? null,
    },
    request,
  });

  return NextResponse.json({ item }, { status: 201 });
}
