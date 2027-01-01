import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const assignSchema = z.union([
  z.object({
    instructorId: z.string().uuid("Select an instructor"),
    isPrimary: z.boolean().default(true),
  }),
  z.object({
    instructorIdentifier: z
      .string()
      .trim()
      .min(1, "Enter instructor email, username, or employee ID"),
    isPrimary: z.boolean().default(true),
  }),
]);

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: sectionId } = await context.params;
  if (!uuidSchema.safeParse(sectionId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid section ID.");
  }

  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: {
      id: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true } },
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
      "You can only view instructor assignments in your authorized campus, academic structure, and department.",
    );
  }

  const items = await db.teachingAssignment.findMany({
    where: { sectionId },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      isPrimary: true,
      createdAt: true,
      instructor: {
        select: {
          id: true,
          fullName: true,
          username: true,
          employeeId: true,
          email: true,
          department: { select: { code: true, name: true } },
        },
      },
    },
  });

  return NextResponse.json({ items });
}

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
    select: {
      id: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true } },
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
      "You can only assign instructors in your authorized campus, academic structure, and department.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const instructor =
    "instructorId" in parsed.data
      ? await db.user.findFirst({
          where: { id: parsed.data.instructorId, role: "INSTRUCTOR", archivedAt: null },
          select: {
            id: true,
            fullName: true,
            departmentId: true,
            divisionId: true,
            campusId: true,
          },
        })
      : await db.user.findFirst({
          where: {
            role: "INSTRUCTOR",
            archivedAt: null,
            OR: [
              { email: parsed.data.instructorIdentifier.toLowerCase() },
              {
                username: {
                  equals: parsed.data.instructorIdentifier,
                  mode: "insensitive" as const,
                },
              },
              {
                employeeId: {
                  equals: parsed.data.instructorIdentifier,
                  mode: "insensitive" as const,
                },
              },
            ],
          },
          select: {
            id: true,
            fullName: true,
            departmentId: true,
            divisionId: true,
            campusId: true,
          },
        });

  if (!instructor) {
    return apiError(
      404,
      "NOT_FOUND",
      "No active instructor found with that email, username, or employee ID.",
    );
  }

  if (
    section.course.divisionId &&
    instructor.divisionId &&
    instructor.divisionId !== section.course.divisionId
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "Instructor belongs to a different academic structure than this course section.",
    );
  }

  if (
    section.course.campusId &&
    instructor.campusId &&
    instructor.campusId !== section.course.campusId
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "Instructor belongs to a different campus than this course section.",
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
    metaJson: {
      instructorId: instructor.id,
      isPrimary: parsed.data.isPrimary,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json(
    { item: assignment, instructorName: instructor.fullName },
    { status: 201 },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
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
    select: {
      id: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true } },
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
      "You can only remove instructor assignments in your authorized campus, academic structure, and department.",
    );
  }

  const { searchParams } = new URL(request.url);
  let instructorId = searchParams.get("instructorId")?.trim() ?? "";
  if (!instructorId) {
    try {
      const body = (await request.json()) as { instructorId?: string };
      instructorId = body.instructorId?.trim() ?? "";
    } catch {
      // handled below
    }
  }
  if (!uuidSchema.safeParse(instructorId).success) {
    return apiError(400, "BAD_REQUEST", "Provide a valid instructorId.");
  }

  await db.teachingAssignment.deleteMany({
    where: { sectionId, instructorId },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_INSTRUCTOR_REMOVED",
    entityType: "Section",
    entityId: sectionId,
    metaJson: {
      instructorId,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json({ ok: true });
}
