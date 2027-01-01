import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateProgramSchema = z.object({
  code: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(2).max(160).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const program = await db.program.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
    },
  });
  if (!program) return apiError(404, "NOT_FOUND", "Study program not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: program.campusId,
      divisionId: program.divisionId,
      departmentId: program.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot edit programs outside your assigned campus and academic structure.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateProgramSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const updated = await db.program.update({
    where: { id },
    data: {
      ...(parsed.data.code !== undefined ? { code: parsed.data.code.toUpperCase() } : {}),
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
    },
    select: { id: true, code: true, name: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "PROGRAM_UPDATED",
    entityType: "Program",
    entityId: id,
    metaJson: { code: updated.code, name: updated.name, divisionId: program.divisionId },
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

  const program = await db.program.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
    },
  });
  if (!program) return apiError(404, "NOT_FOUND", "Program not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: program.campusId,
      divisionId: program.divisionId,
      departmentId: program.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot archive programs outside your assigned campus and academic structure.",
    );
  }

  await db.program.update({
    where: { id },
    data: { archivedAt: new Date() },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "PROGRAM_ARCHIVED",
    entityType: "Program",
    entityId: id,
    metaJson: { code: program.code, name: program.name, divisionId: program.divisionId },
    request,
  });

  return NextResponse.json({ ok: true });
}
