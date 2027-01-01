import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { isWithinSubmissionDeadline } from "@/lib/exam-engine";
import {
  CONCURRENT_EXAM_MESSAGE,
  isLeaseExpired,
  isLeaseOwnerSessionActive,
  makeSessionLeaseToken,
} from "@/lib/exam-session-lock";
import { getQuizLockSingleSession } from "@/lib/quiz-review";

const uuidSchema = z.string().uuid();
const saveAnswerSchema = z.object({
  answerJson: z.unknown().nullable().optional(),
  isFlagged: z.boolean().optional(),
  revision: z.coerce.number().int().min(1),
});

interface UpsertedAnswerRow {
  questionId: string;
  answerJson: unknown;
  isFlagged: boolean;
  revision: number;
  savedAt: Date;
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; questionId: string }> },
) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: attemptId, questionId } = await context.params;
  if (!uuidSchema.safeParse(attemptId).success || !uuidSchema.safeParse(questionId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt or question ID.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = saveAnswerSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  // Lean parallel lookup without joining all AttemptQuestion rows or holding a transaction open.
  const [attempt, attemptQuestion] = await Promise.all([
    db.attempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        quizId: true,
        studentId: true,
        status: true,
        deadlineAt: true,
        activeSessionToken: true,
        lastActivityAt: true,
      },
    }),
    db.attemptQuestion.findUnique({
      where: { attemptId_questionId: { attemptId, questionId } },
      select: {
        id: true,
        optionOrderJson: true,
        question: { select: { type: true } },
      },
    }),
  ]);

  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot modify another student's attempt.");
  }
  if (!attemptQuestion) {
    return apiError(404, "NOT_FOUND", "Question is not part of this attempt.");
  }
  if (attempt.status !== "IN_PROGRESS") {
    return apiError(409, "CONFLICT", "This attempt has already been submitted.");
  }

  const now = new Date();
  if (!isWithinSubmissionDeadline(attempt.deadlineAt, now)) {
    return apiError(403, "FORBIDDEN", "Deadline has passed. Answer rejected.");
  }

  // Enforce Block Concurrent Sessions rule on answer saves so a second live device
  // cannot overwrite answers while another unexpired session holds the attempt lease.
  const leaseToken = makeSessionLeaseToken(auth.session.sessionId);
  const enforceLock = await getQuizLockSingleSession(db, attempt.quizId);
  if (
    enforceLock &&
    attempt.activeSessionToken &&
    attempt.activeSessionToken !== leaseToken &&
    !isLeaseExpired(attempt.lastActivityAt, now) &&
    (await isLeaseOwnerSessionActive(db, attempt.activeSessionToken, now))
  ) {
    void writeAuditLog({
      actorId: auth.session.user.id,
      action: "EXAM_CONCURRENT_SAVE_BLOCKED",
      entityType: "Attempt",
      entityId: attempt.id,
      metaJson: { quizId: attempt.quizId, questionId },
      request,
    }).catch(() => {});
    return apiError(409, "CONFLICT", CONCURRENT_EXAM_MESSAGE);
  }

  const hasAnswerField = parsed.data.answerJson !== undefined;
  if (
    hasAnswerField &&
    parsed.data.answerJson !== null &&
    Array.isArray(attemptQuestion.optionOrderJson) &&
    attemptQuestion.optionOrderJson.length > 0
  ) {
    const validKeys = new Set(
      attemptQuestion.optionOrderJson.filter((k): k is string => typeof k === "string"),
    );
    const qType = attemptQuestion.question.type;
    if (qType === "SINGLE_CHOICE" && parsed.data.answerJson !== "") {
      if (typeof parsed.data.answerJson !== "string" || !validKeys.has(parsed.data.answerJson)) {
        return apiError(400, "VALIDATION_ERROR", "Selected answer option is not valid.");
      }
    } else if (qType === "MULTIPLE_CHOICE") {
      if (
        !Array.isArray(parsed.data.answerJson) ||
        parsed.data.answerJson.some((k) => typeof k !== "string" || !validKeys.has(k))
      ) {
        return apiError(400, "VALIDATION_ERROR", "One or more selected options are not valid.");
      }
    }
  }

  const newId = randomUUID();
  const serializedAnswer = hasAnswerField ? JSON.stringify(parsed.data.answerJson) : null;
  const hasFlagField = parsed.data.isFlagged !== undefined;
  const flagValue = parsed.data.isFlagged ?? false;

  // Single atomic conditional UPSERT: eliminates interactive transaction lock and
  // guarantees a late retry (revision <= existing revision) NEVER overwrites a newer answer.
  const rows = await db.$queryRaw<UpsertedAnswerRow[]>`
    INSERT INTO "AttemptAnswer" ("id", "attemptId", "questionId", "answerJson", "isFlagged", "revision", "savedAt", "createdAt", "updatedAt")
    VALUES (
      ${newId}::uuid,
      ${attemptId}::uuid,
      ${questionId}::uuid,
      ${serializedAnswer}::jsonb,
      ${flagValue},
      ${parsed.data.revision},
      ${now},
      ${now},
      ${now}
    )
    ON CONFLICT ("attemptId", "questionId") DO UPDATE SET
      "answerJson" = CASE WHEN ${hasAnswerField} THEN EXCLUDED."answerJson" ELSE "AttemptAnswer"."answerJson" END,
      "isFlagged"  = CASE WHEN ${hasFlagField} THEN EXCLUDED."isFlagged" ELSE "AttemptAnswer"."isFlagged" END,
      "revision"   = EXCLUDED."revision",
      "savedAt"    = EXCLUDED."savedAt",
      "updatedAt"  = EXCLUDED."updatedAt"
    WHERE "AttemptAnswer"."revision" < EXCLUDED."revision"
    RETURNING "questionId", "answerJson", "isFlagged", "revision", "savedAt"
  `;

  if (rows.length > 0) {
    // Update lastActivityAt asynchronously outside the critical save path.
    void db.attempt
      .update({ where: { id: attemptId }, data: { lastActivityAt: now } })
      .catch(() => {});

    return NextResponse.json({
      answer: rows[0],
      ignoredStale: false,
      serverNow: now.toISOString(),
    });
  }

  const existing = await db.attemptAnswer.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
    select: { questionId: true, answerJson: true, isFlagged: true, revision: true, savedAt: true },
  });

  return NextResponse.json({
    answer: existing,
    ignoredStale: true,
    serverNow: now.toISOString(),
  });
}
