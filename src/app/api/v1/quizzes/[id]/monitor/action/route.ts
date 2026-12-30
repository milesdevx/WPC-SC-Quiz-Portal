import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptEventType, AttemptStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { submitAttemptIdempotent } from "@/lib/exam-engine";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();
const actionSchema = z.object({
  attemptId: z.string().uuid(),
  action: z.enum(["ADD_TIME", "UNLOCK", "FORCE_SUBMIT", "REMOVE"]),
  minutes: z.coerce.number().int().min(1).max(180).optional(),
  reason: z.string().trim().min(3, "Provide a reason for this action").max(500),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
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
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const attempt = await db.attempt.findFirst({
    where: { id: parsed.data.attemptId, quizId },
    select: {
      id: true,
      studentId: true,
      attemptNumber: true,
      status: true,
      deadlineAt: true,
      extraMinutesAdded: true,
    },
  });
  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");

  let removedResult = false;
  if (parsed.data.action === "ADD_TIME") {
    const mins = parsed.data.minutes ?? 10;
    const nextDeadline = new Date(attempt.deadlineAt.getTime() + mins * 60_000);
    await db.$transaction([
      db.attempt.update({
        where: { id: attempt.id },
        data: {
          deadlineAt: nextDeadline,
          extraMinutesAdded: attempt.extraMinutesAdded + mins,
        },
      }),
      db.attemptEvent.create({
        data: {
          attemptId: attempt.id,
          eventType: AttemptEventType.TIME_ADDED,
          metadataJson: { minutes: mins, reason: parsed.data.reason },
        },
      }),
    ]);
  } else if (parsed.data.action === "UNLOCK") {
    await db.$transaction([
      db.attempt.update({
        where: { id: attempt.id },
        data: { activeSessionToken: null },
      }),
      db.attemptEvent.create({
        data: {
          attemptId: attempt.id,
          eventType: AttemptEventType.ATTEMPT_UNLOCKED,
          metadataJson: { reason: parsed.data.reason },
        },
      }),
    ]);
  } else if (parsed.data.action === "REMOVE") {
    const resultDelete = await db.$transaction(async (tx) => {
      const deletedResults = await tx.result.deleteMany({ where: { attemptId: attempt.id } });
      await tx.attempt.delete({ where: { id: attempt.id } });
      return deletedResults.count;
    });
    removedResult = resultDelete > 0;
  } else {
    await submitAttemptIdempotent(db, attempt.id, AttemptStatus.FORCE_SUBMITTED, {
      reason: parsed.data.reason,
      by: auth.session.user.id,
    });
  }

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: `ATTEMPT_MONITOR_${parsed.data.action}`,
    entityType: "Attempt",
    entityId: attempt.id,
    metaJson: {
      quizId,
      studentId: attempt.studentId,
      attemptNumber: attempt.attemptNumber,
      previousStatus: attempt.status,
      removedResult,
      reason: parsed.data.reason,
      minutes: parsed.data.minutes ?? null,
    },
    request,
  });

  return NextResponse.json({ ok: true });
}
