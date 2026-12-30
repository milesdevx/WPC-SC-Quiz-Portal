import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

const grantSchema = z.union([
  z.object({
    studentIdentifier: z.string().trim().min(1, "Enter student ID, username, or email"),
    extraMinutes: z.coerce.number().int().min(0).max(300).default(0),
    extraTries: z.coerce.number().int().min(0).max(10).default(0),
    reason: z.string().trim().min(3, "Provide a reason").max(500),
  }),
  z.object({
    studentIds: z.array(z.string().uuid()).min(1, "Select at least one student"),
    addExtraTries: z.coerce.number().int().min(1).max(10),
    reason: z.string().trim().min(3, "Provide a reason").max(500),
  }),
  z.object({
    applyToAllAssigned: z.literal(true),
    addExtraTries: z.coerce.number().int().min(1).max(10),
    reason: z.string().trim().min(3, "Provide a reason").max(500),
  }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      courseId: true,
      assignments: { select: { sectionId: true } },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
    return apiError(403, "FORBIDDEN", "Not allowed to manage accommodations for this quiz.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = grantSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  // Bulk or incremental extra attempts
  if ("addExtraTries" in parsed.data) {
    let targetStudentIds: string[] = [];

    if ("studentIds" in parsed.data) {
      targetStudentIds = Array.from(new Set(parsed.data.studentIds));
    } else {
      const sectionIds = quiz.assignments.map((a) => a.sectionId);
      const enrolled =
        sectionIds.length > 0
          ? await db.enrollment.findMany({
              where: { sectionId: { in: sectionIds } },
              select: { studentId: true },
            })
          : [];
      targetStudentIds = Array.from(new Set(enrolled.map((e) => e.studentId)));
    }

    if (targetStudentIds.length === 0) {
      return apiError(404, "NOT_FOUND", "No eligible students found for this quiz.");
    }

    const addTries = parsed.data.addExtraTries;
    const reason = parsed.data.reason;

    await db.$transaction(async (tx) => {
      for (const studentId of targetStudentIds) {
        await tx.quizAccommodation.upsert({
          where: { quizId_studentId: { quizId, studentId } },
          update: {
            extraTries: { increment: addTries },
            reason,
            grantedById: auth.session.user.id,
          },
          create: {
            quizId,
            studentId,
            extraMinutes: 0,
            extraTries: addTries,
            reason,
            grantedById: auth.session.user.id,
          },
        });
      }
    });

    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "QUIZ_EXTRA_ATTEMPTS_GRANTED",
      entityType: "Quiz",
      entityId: quizId,
      metaJson: {
        studentCount: targetStudentIds.length,
        addExtraTries: addTries,
        reason,
      },
      request,
    });

    return NextResponse.json(
      { ok: true, updatedCount: targetStudentIds.length, addExtraTries: addTries },
      { status: 201 },
    );
  }

  // Single student accommodation (backward-compatible)
  const id = parsed.data.studentIdentifier.trim();
  const student = await db.user.findFirst({
    where: {
      role: "STUDENT",
      archivedAt: null,
      OR: [
        { studentId: { equals: id, mode: "insensitive" } },
        { username: { equals: id, mode: "insensitive" } },
        { email: id.toLowerCase() },
      ],
    },
    select: { id: true, fullName: true, studentId: true },
  });
  if (!student) return apiError(404, "NOT_FOUND", "Student account not found.");

  const item = await db.quizAccommodation.upsert({
    where: { quizId_studentId: { quizId, studentId: student.id } },
    update: {
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
      grantedById: auth.session.user.id,
    },
    create: {
      quizId,
      studentId: student.id,
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
      grantedById: auth.session.user.id,
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_ACCOMMODATION_GRANTED",
    entityType: "Quiz",
    entityId: quizId,
    metaJson: {
      studentId: student.id,
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
    },
    request,
  });

  return NextResponse.json({ item, student }, { status: 201 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, courseId: true },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
    return apiError(403, "FORBIDDEN", "Not allowed to manage accommodations for this quiz.");
  }

  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId");
  if (studentId && !uuidSchema.safeParse(studentId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid student ID.");
  }

  const updated = await db.quizAccommodation.updateMany({
    where: {
      quizId,
      extraTries: { gt: 0 },
      ...(studentId ? { studentId } : {}),
    },
    data: { extraTries: 0 },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_EXTRA_ATTEMPTS_RESET",
    entityType: "Quiz",
    entityId: quizId,
    metaJson: { resetCount: updated.count, studentId: studentId ?? "ALL" },
    request,
  });

  return NextResponse.json({ ok: true, resetCount: updated.count });
}
