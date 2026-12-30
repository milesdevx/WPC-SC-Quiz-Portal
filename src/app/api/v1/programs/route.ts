import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDivision, divisionPrismaFilter } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createProgramSchema = z.object({
  departmentId: z.string().uuid("Select a department"),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  nameAm: z.string().trim().max(160).optional().or(z.literal("")),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const departmentId = searchParams.get("departmentId")?.trim() || null;

  const items = await db.program.findMany({
    where: {
      archivedAt: null,
      ...divisionPrismaFilter(auth.session.user, divisionId),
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
      departmentId: true,
      division: { select: { id: true, code: true, shortName: true } },
      department: { select: { name: true, code: true } },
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
    select: { id: true, divisionId: true },
  });
  if (!dept) return apiError(404, "NOT_FOUND", "Department not found.");

  if (!canAccessDivision(auth.session.user, dept.divisionId)) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot create programs for a department outside your program.",
    );
  }

  const existing = await db.program.findUnique({ where: { code: parsed.data.code } });
  if (existing) return apiError(409, "CONFLICT", "A program with this code already exists.");

  const item = await db.program.create({
    data: {
      divisionId: dept.divisionId,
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
      departmentId: true,
      division: { select: { id: true, code: true, shortName: true } },
      department: { select: { name: true, code: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "PROGRAM_CREATED",
    entityType: "Program",
    entityId: item.id,
    metaJson: { code: item.code, divisionId: item.divisionId, departmentId: item.departmentId },
    request,
  });

  return NextResponse.json({ item }, { status: 201 });
}
