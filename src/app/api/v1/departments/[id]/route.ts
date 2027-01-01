import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateDeptSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  nameAm: z.string().trim().max(140).optional().or(z.literal("")),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const existingDept = await db.department.findUnique({
    where: { id },
    select: { id: true, divisionId: true, campusId: true },
  });
  if (!existingDept) return apiError(404, "NOT_FOUND", "Department not found.");
  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: existingDept.campusId,
      divisionId: existingDept.divisionId,
      departmentId: existingDept.id,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot update departments outside your assigned campus and academic structure.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateDeptSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const updated = await db.department.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.nameAm !== undefined ? { nameAm: parsed.data.nameAm || null } : {}),
      ...(parsed.data.colorHex !== undefined ? { colorHex: parsed.data.colorHex } : {}),
    },
    select: { id: true, code: true, name: true, nameAm: true, colorHex: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "DEPARTMENT_UPDATED",
    entityType: "Department",
    entityId: id,
    request,
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const existingDept = await db.department.findUnique({
    where: { id },
    select: { id: true, divisionId: true, campusId: true },
  });
  if (!existingDept) return apiError(404, "NOT_FOUND", "Department not found.");
  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: existingDept.campusId,
      divisionId: existingDept.divisionId,
      departmentId: existingDept.id,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot archive departments outside your assigned campus and academic structure.",
    );
  }

  await db.department.update({
    where: { id },
    data: { archivedAt: new Date() },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "DEPARTMENT_ARCHIVED",
    entityType: "Department",
    entityId: id,
    request,
  });

  return NextResponse.json({ ok: true });
}
