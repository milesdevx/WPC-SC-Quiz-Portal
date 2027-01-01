import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { parseCsvRecords } from "@/lib/csv-import";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const enrollSchema = z.union([
  z.object({
    studentIds: z.array(z.string().uuid()).min(1, "Select at least one student"),
  }),
  z.object({
    studentIdentifier: z.string().trim().min(1, "Enter student ID, username, or email"),
  }),
  z.object({
    csvText: z.string().min(1, "Provide CSV student identifiers"),
  }),
  z.object({
    departmentId: z.string().uuid(),
    programId: z.string().uuid().optional().or(z.literal("")),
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
      code: true,
      name: true,
      capacity: true,
      course: {
        select: { code: true, title: true, departmentId: true, divisionId: true, campusId: true },
      },
      term: { select: { code: true, name: true } },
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
      "You can only view enrollments in your authorized campus, academic structure, and department.",
    );
  }

  const enrollments = await db.enrollment.findMany({
    where: { sectionId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      student: {
        select: {
          id: true,
          fullName: true,
          username: true,
          studentId: true,
          email: true,
          status: true,
          department: { select: { code: true, name: true } },
          program: { select: { code: true, name: true } },
        },
      },
    },
  });

  return NextResponse.json({
    section: {
      id: section.id,
      code: section.code,
      name: section.name,
      capacity: section.capacity,
      enrolledCount: enrollments.length,
      remainingSeats:
        section.capacity !== null ? Math.max(0, section.capacity - enrollments.length) : null,
      course: section.course,
      term: section.term,
    },
    items: enrollments,
  });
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
      capacity: true,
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
      "You can only enroll students in your authorized campus, academic structure, and department.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const divisionScope = section.course.divisionId ? { divisionId: section.course.divisionId } : {};
  const campusScope = section.course.campusId ? { campusId: section.course.campusId } : {};

  let students: Array<{ id: string }> = [];

  if ("studentIds" in parsed.data) {
    students = await db.user.findMany({
      where: {
        id: { in: parsed.data.studentIds },
        role: "STUDENT",
        archivedAt: null,
        status: "ACTIVE",
        ...divisionScope,
        ...campusScope,
      },
      select: { id: true },
    });
  } else if ("departmentId" in parsed.data) {
    students = await db.user.findMany({
      where: {
        role: "STUDENT",
        archivedAt: null,
        status: "ACTIVE",
        departmentId: parsed.data.departmentId,
        ...(parsed.data.programId ? { programId: parsed.data.programId } : {}),
        ...divisionScope,
        ...campusScope,
      },
      select: { id: true },
    });
  } else {
    const identifiers: string[] = [];
    if ("studentIdentifier" in parsed.data) {
      identifiers.push(parsed.data.studentIdentifier.trim());
    } else {
      const records = parseCsvRecords(parsed.data.csvText);
      for (let i = 0; i < records.length; i++) {
        const cell = records[i]?.[0]?.trim() ?? "";
        if (!cell) continue;
        if (i === 0 && /^(studentid|username|email|identifier)$/i.test(cell)) continue;
        identifiers.push(cell);
      }
    }

    if (identifiers.length === 0) {
      return apiError(400, "VALIDATION_ERROR", "No student identifiers found.");
    }

    students = await db.user.findMany({
      where: {
        role: "STUDENT",
        archivedAt: null,
        ...divisionScope,
        ...campusScope,
        OR: identifiers.flatMap((id) => [
          { studentId: { equals: id, mode: "insensitive" as const } },
          { username: { equals: id, mode: "insensitive" as const } },
          { email: id.toLowerCase() },
        ]),
      },
      select: { id: true },
    });
  }

  if (students.length === 0) {
    return apiError(
      404,
      "NOT_FOUND",
      "No matching eligible student accounts were found in this campus and academic structure.",
    );
  }

  const outcome = await db.$transaction(async (tx) => {
    const existing = await tx.enrollment.findMany({
      where: { sectionId, studentId: { in: students.map((s) => s.id) } },
      select: { studentId: true },
    });
    const alreadyIds = new Set(existing.map((e) => e.studentId));
    const toInsert = students.filter((s) => !alreadyIds.has(s.id));

    if (section.capacity !== null && toInsert.length > 0) {
      const currentCount = await tx.enrollment.count({ where: { sectionId } });
      if (currentCount + toInsert.length > section.capacity) {
        return {
          capacityExceeded: true as const,
          remaining: Math.max(0, section.capacity - currentCount),
          requested: toInsert.length,
        };
      }
    }

    if (toInsert.length === 0) {
      return { capacityExceeded: false as const, enrolledCount: 0 };
    }

    const result = await tx.enrollment.createMany({
      data: toInsert.map((s) => ({ studentId: s.id, sectionId })),
      skipDuplicates: true,
    });

    return { capacityExceeded: false as const, enrolledCount: result.count };
  });

  if (outcome.capacityExceeded) {
    return apiError(
      409,
      "CONFLICT",
      `Section capacity exceeded. Only ${outcome.remaining} seat(s) left, cannot enroll ${outcome.requested} student(s).`,
    );
  }

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_STUDENTS_ENROLLED",
    entityType: "Section",
    entityId: sectionId,
    metaJson: {
      matched: students.length,
      enrolled: outcome.enrolledCount,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json(
    {
      matchedCount: students.length,
      enrolledCount: outcome.enrolledCount,
      skippedDuplicates: students.length - outcome.enrolledCount,
    },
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
      "You can only remove enrollments in your authorized campus, academic structure, and department.",
    );
  }

  const { searchParams } = new URL(request.url);
  let studentId = searchParams.get("studentId")?.trim() ?? "";
  if (!studentId) {
    try {
      const body = (await request.json()) as { studentId?: string };
      studentId = body.studentId?.trim() ?? "";
    } catch {
      // handled below
    }
  }
  if (!uuidSchema.safeParse(studentId).success) {
    return apiError(400, "BAD_REQUEST", "Provide a valid studentId.");
  }

  await db.enrollment.deleteMany({
    where: { sectionId, studentId },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_STUDENT_UNENROLLED",
    entityType: "Section",
    entityId: sectionId,
    metaJson: {
      studentId,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    },
    request,
  });

  return NextResponse.json({ ok: true });
}
