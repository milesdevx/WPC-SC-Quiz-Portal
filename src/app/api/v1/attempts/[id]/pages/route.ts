import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { type RawQuestionSnapshot, sanitizeSnapshotForStudent } from "@/lib/exam-engine";
import {
  CONCURRENT_EXAM_MESSAGE,
  isLeaseExpired,
  isLeaseOwnerSessionActive,
  makeSessionLeaseToken,
} from "@/lib/exam-session-lock";
import { getAttemptQuestionsPerPage, getQuizLockSingleSession } from "@/lib/quiz-review";

const uuidSchema = z.string().uuid();

/**
 * Returns ONLY a single sanitized page of questions for an active or owned attempt.
 * Used by background next-page preloading so large exams (25-100 questions) avoid
 * redundant full-attempt queries and never leak correct answers or grading data.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: attemptId } = await context.params;
  if (!uuidSchema.safeParse(attemptId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt ID.");
  }

  const { searchParams } = new URL(request.url);
  const rawPage = Number(searchParams.get("page") ?? "1");
  const requestedPage = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      quizId: true,
      studentId: true,
      status: true,
      deadlineAt: true,
      activeSessionToken: true,
      lastActivityAt: true,
      _count: { select: { questions: true } },
    },
  });

  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot access another student's attempt.");
  }

  const now = new Date();
  if (attempt.status === "IN_PROGRESS") {
    const enforceLock = await getQuizLockSingleSession(db, attempt.quizId);
    const leaseToken = makeSessionLeaseToken(auth.session.sessionId);
    if (
      enforceLock &&
      attempt.activeSessionToken &&
      attempt.activeSessionToken !== leaseToken &&
      !isLeaseExpired(attempt.lastActivityAt, now) &&
      (await isLeaseOwnerSessionActive(db, attempt.activeSessionToken, now))
    ) {
      return apiError(409, "CONFLICT", CONCURRENT_EXAM_MESSAGE);
    }
  }

  const pageSize = await getAttemptQuestionsPerPage(db, attempt.id, attempt.quizId);
  const totalQuestions = attempt._count.questions;
  const totalPages = Math.max(1, Math.ceil(totalQuestions / pageSize));
  const safePage = Math.min(totalPages, requestedPage);
  const skip = (safePage - 1) * pageSize;

  const slice = await db.attemptQuestion.findMany({
    where: { attemptId },
    orderBy: { displayOrder: "asc" },
    skip,
    take: pageSize,
    select: {
      questionId: true,
      displayOrder: true,
      snapshotJson: true,
      optionOrderJson: true,
    },
  });

  const questions = slice.map((aq) =>
    sanitizeSnapshotForStudent(
      aq.snapshotJson as unknown as RawQuestionSnapshot,
      aq.displayOrder,
      (aq.optionOrderJson as string[] | null) ?? null,
    ),
  );

  return NextResponse.json({
    page: safePage,
    pageSize,
    totalQuestions,
    totalPages,
    serverNow: now.toISOString(),
    deadlineAt: attempt.deadlineAt.toISOString(),
    questions,
  });
}
