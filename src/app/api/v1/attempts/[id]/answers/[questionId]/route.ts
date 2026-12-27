import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { isWithinSubmissionDeadline } from "@/lib/exam-engine";

const uuidSchema = z.string().uuid();
const saveAnswerSchema = z.object({
  answerJson: z.unknown().nullable().optional(),
  isFlagged: z.boolean().optional(),
  revision: z.coerce.number().int().min(1),
});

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

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      deadlineAt: true,
      questions: { where: { questionId }, select: { id: true } },
    },
  });

  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot modify another student's attempt.");
  }
  if (attempt.questions.length === 0) {
    return apiError(404, "NOT_FOUND", "Question is not part of this attempt.");
  }
  if (attempt.status !== "IN_PROGRESS") {
    return apiError(409, "CONFLICT", "This attempt has already been submitted.");
  }

  const now = new Date();
  if (!isWithinSubmissionDeadline(attempt.deadlineAt, now)) {
    return apiError(403, "FORBIDDEN", "Deadline has passed. Answer rejected.");
  }

  const existing = await db.attemptAnswer.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
    select: { id: true, revision: true, answerJson: true, isFlagged: true, savedAt: true },
  });

  // Late-retry guard: never overwrite a newer revision with an older/duplicate request.
  if (existing && parsed.data.revision <= existing.revision) {
    return NextResponse.json({
      answer: existing,
      ignoredStale: true,
      serverNow: now.toISOString(),
    });
  }

  const saved = await db.$transaction(async (tx) => {
    await tx.attempt.update({
      where: { id: attemptId },
      data: { lastActivityAt: now },
    });

    return tx.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: {
        ...(parsed.data.answerJson !== undefined
          ? { answerJson: parsed.data.answerJson as Prisma.InputJsonValue }
          : {}),
        ...(parsed.data.isFlagged !== undefined ? { isFlagged: parsed.data.isFlagged } : {}),
        revision: parsed.data.revision,
        savedAt: now,
      },
      create: {
        attemptId,
        questionId,
        ...(parsed.data.answerJson !== undefined
          ? { answerJson: parsed.data.answerJson as Prisma.InputJsonValue }
          : {}),
        isFlagged: parsed.data.isFlagged ?? false,
        revision: parsed.data.revision,
        savedAt: now,
      },
      select: {
        questionId: true,
        answerJson: true,
        isFlagged: true,
        revision: true,
        savedAt: true,
      },
    });
  });

  return NextResponse.json({
    answer: saved,
    ignoredStale: false,
    serverNow: now.toISOString(),
  });
}
