import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { gradeAttemptAndPersistResult } from "@/lib/grading-engine";
import { createNotificationsForUsers } from "@/lib/notifications";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { setQuizShowAnswers } from "@/lib/quiz-review";

const uuidSchema = z.string().uuid();
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("AUTO_GRADE_ALL") }),
  z.object({
    action: z.literal("RELEASE_RESULTS"),
    showAnswers: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("SET_REVIEW_VISIBILITY"),
    showAnswers: z.boolean(),
  }),
  z.object({
    action: z.literal("MANUAL_GRADE"),
    attemptAnswerId: z.string().uuid(),
    attemptId: z.string().uuid(),
    awardedMarks: z.coerce.number().min(0).max(1000),
    comment: z.string().trim().max(1000).optional(),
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
    select: { id: true, title: true, courseId: true, course: { select: { code: true } } },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
    return apiError(403, "FORBIDDEN", "Not allowed to grade this quiz.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  if (parsed.data.action === "AUTO_GRADE_ALL") {
    const submitted = await db.attempt.findMany({
      where: { quizId, status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "FORCE_SUBMITTED"] } },
      select: { id: true },
    });
    for (const a of submitted) {
      await gradeAttemptAndPersistResult(db, a.id);
    }
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "QUIZ_AUTO_GRADED",
      entityType: "Quiz",
      entityId: quizId,
      metaJson: { gradedCount: submitted.length },
      request,
    });
    return NextResponse.json({ ok: true, gradedCount: submitted.length });
  }

  if (parsed.data.action === "SET_REVIEW_VISIBILITY") {
    await setQuizShowAnswers(db, quizId, parsed.data.showAnswers);
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "QUIZ_REVIEW_VISIBILITY_UPDATED",
      entityType: "Quiz",
      entityId: quizId,
      metaJson: { showAnswers: parsed.data.showAnswers },
      request,
    });
    return NextResponse.json({ ok: true, showAnswers: parsed.data.showAnswers });
  }

  if (parsed.data.action === "RELEASE_RESULTS") {
    const now = new Date();
    await db.$transaction([
      db.quiz.update({ where: { id: quizId }, data: { resultsReleasedAt: now } }),
      db.result.updateMany({
        where: { quizId, releasedAt: null },
        data: { releasedAt: now },
      }),
    ]);
    if (typeof parsed.data.showAnswers === "boolean") {
      await setQuizShowAnswers(db, quizId, parsed.data.showAnswers);
    }
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "QUIZ_RESULTS_RELEASED",
      entityType: "Quiz",
      entityId: quizId,
      metaJson:
        typeof parsed.data.showAnswers === "boolean"
          ? { showAnswers: parsed.data.showAnswers }
          : undefined,
      request,
    });
    const releasedResults = await db.result.findMany({
      where: { quizId },
      select: { studentId: true },
    });
    await createNotificationsForUsers({
      userIds: releasedResults.map((r) => r.studentId),
      type: "RESULT_RELEASED",
      title: `Results released: ${quiz.title}`,
      body: `${quiz.course.code} — Your quiz score is now available on your Results page.`,
      linkUrl: "/student/results",
    });
    return NextResponse.json({ ok: true, releasedAt: now.toISOString() });
  }

  // MANUAL_GRADE
  const answer = await db.attemptAnswer.findUnique({
    where: { id: parsed.data.attemptAnswerId },
    select: {
      id: true,
      attemptId: true,
      questionId: true,
      attempt: {
        select: {
          quizId: true,
          questions: { select: { questionId: true, marks: true } },
        },
      },
    },
  });
  if (!answer || answer.attempt.quizId !== quizId) {
    return apiError(404, "NOT_FOUND", "Answer not found for this quiz.");
  }

  const maxMarks = Number(
    answer.attempt.questions.find((q) => q.questionId === answer.questionId)?.marks ?? 1,
  );
  if (parsed.data.awardedMarks > maxMarks) {
    return apiError(400, "VALIDATION_ERROR", `Marks cannot exceed ${maxMarks}.`);
  }

  await db.grade.upsert({
    where: { attemptAnswerId: answer.id },
    update: {
      graderId: auth.session.user.id,
      awardedMarks: parsed.data.awardedMarks,
      maxMarks,
      isAutoGraded: false,
      comment: parsed.data.comment ?? null,
      gradedAt: new Date(),
    },
    create: {
      attemptAnswerId: answer.id,
      graderId: auth.session.user.id,
      awardedMarks: parsed.data.awardedMarks,
      maxMarks,
      isAutoGraded: false,
      comment: parsed.data.comment ?? null,
    },
  });

  await gradeAttemptAndPersistResult(db, answer.attemptId);

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "GRADE_MANUALLY_UPDATED",
    entityType: "AttemptAnswer",
    entityId: answer.id,
    metaJson: { awardedMarks: parsed.data.awardedMarks, maxMarks },
    request,
  });

  return NextResponse.json({ ok: true });
}
