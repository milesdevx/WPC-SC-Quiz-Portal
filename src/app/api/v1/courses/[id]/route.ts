import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateCourseSchema = z.object({
  code: z.string().trim().min(2).max(32).optional(),
  title: z.string().trim().min(2).max(180).optional(),
  titleAm: z.string().trim().max(180).optional().or(z.literal("")),
  creditHours: z.coerce.number().int().min(1).max(20).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const course = await db.course.findUnique({
    where: { id },
    select: { id: true, departmentId: true, divisionId: true, campusId: true },
  });
  if (!course) return apiError(404, "NOT_FOUND", "Course not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: course.campusId,
      divisionId: course.divisionId,
      departmentId: course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only edit courses in your authorized campus, academic structure, and department.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateCourseSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const updated = await db.course.update({
    where: { id },
    data: {
      ...(parsed.data.code !== undefined ? { code: parsed.data.code.toUpperCase() } : {}),
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.titleAm !== undefined ? { titleAm: parsed.data.titleAm || null } : {}),
      ...(parsed.data.creditHours !== undefined ? { creditHours: parsed.data.creditHours } : {}),
    },
    select: { id: true, code: true, title: true, creditHours: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "COURSE_UPDATED",
    entityType: "Course",
    entityId: id,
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

  const course = await db.course.findUnique({
    where: { id },
    select: { id: true, departmentId: true, divisionId: true, campusId: true },
  });
  if (!course) return apiError(404, "NOT_FOUND", "Course not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: course.campusId,
      divisionId: course.divisionId,
      departmentId: course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only archive courses in your authorized campus, academic structure, and department.",
    );
  }

  await db.course.update({ where: { id }, data: { archivedAt: new Date() } });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "COURSE_ARCHIVED",
    entityType: "Course",
    entityId: id,
    request,
  });

  return NextResponse.json({ ok: true });
}
