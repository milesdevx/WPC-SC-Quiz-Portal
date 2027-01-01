import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateSectionSchema = z.object({
  code: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const section = await db.section.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true, code: true } },
    },
  });
  if (!section) return apiError(404, "NOT_FOUND", "Section not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: section.course.campusId,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only edit sections in your authorized campus, academic structure, and department.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateSectionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const updated = await db.section.update({
    where: { id },
    data: {
      ...(parsed.data.code !== undefined ? { code: parsed.data.code.toUpperCase() } : {}),
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
    },
    select: { id: true, code: true, name: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_UPDATED",
    entityType: "Section",
    entityId: id,
    metaJson: {
      code: updated.code,
      name: updated.name,
      courseCode: section.course.code,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const section = await db.section.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true, code: true } },
    },
  });
  if (!section) return apiError(404, "NOT_FOUND", "Section not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: section.course.campusId,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only delete sections in your authorized campus, academic structure, and department.",
    );
  }

  await db.section.update({
    where: { id },
    data: { archivedAt: new Date() },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_ARCHIVED",
    entityType: "Section",
    entityId: id,
    metaJson: {
      code: section.code,
      name: section.name,
      courseCode: section.course.code,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json({ ok: true });
}
