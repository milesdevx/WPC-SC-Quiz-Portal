import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDepartment } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const assignSchema = z.object({
  instructorIdentifier: z.string().trim().min(1, "Enter instructor email or employee ID"),
  isPrimary: z.boolean().default(true),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: sectionId } = await context.params;
  if (!uuidSchema.safeParse(sectionId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid section ID.");
  }

  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: { id: true, course: { select: { departmentId: true } } },
  });
  if (!section) return apiError(404, "NOT_FOUND", "Section not found.");

  if (
    !canAccessDepartment(
      auth.session.user.role,
      auth.session.user.departmentId,
      section.course.departmentId,
    )
  ) {
    return apiError(403, "FORBIDDEN", "You can only assign instructors in your own department.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const id = parsed.data.instructorIdentifier.trim();
  const instructor = await db.user.findFirst({
    where: {
      role: "INSTRUCTOR",
      archivedAt: null,
      OR: [
        { email: id.toLowerCase() },
        { employeeId: { equals: id, mode: "insensitive" as const } },
      ],
    },
    select: { id: true, fullName: true, departmentId: true },
  });

  if (!instructor) {
    return apiError(404, "NOT_FOUND", "No active instructor found with that email or employee ID.");
  }

  if (
    auth.session.user.role === "DEPT_HEAD" &&
    instructor.departmentId &&
    instructor.departmentId !== section.course.departmentId
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "Department heads can only assign instructors from their own department.",
    );
  }

  const assignment = await db.teachingAssignment.upsert({
    where: {
      instructorId_sectionId: { instructorId: instructor.id, sectionId },
    },
    update: { isPrimary: parsed.data.isPrimary },
    create: {
      instructorId: instructor.id,
      sectionId,
      isPrimary: parsed.data.isPrimary,
    },
    select: { id: true, instructorId: true, sectionId: true, isPrimary: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_INSTRUCTOR_ASSIGNED",
    entityType: "Section",
    entityId: sectionId,
    metaJson: { instructorId: instructor.id, isPrimary: parsed.data.isPrimary },
    request,
  });

  return NextResponse.json(
    { item: assignment, instructorName: instructor.fullName },
    { status: 201 },
  );
}
