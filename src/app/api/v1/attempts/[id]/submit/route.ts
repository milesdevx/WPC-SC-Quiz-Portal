import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptStatus } from "@/generated/prisma/client";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { submitAttemptIdempotent } from "@/lib/exam-engine";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: attemptId } = await context.params;
  if (!uuidSchema.safeParse(attemptId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt ID.");
  }

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, studentId: true, deadlineAt: true },
  });
  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot submit another student's attempt.");
  }

  const isExpired = Date.now() >= attempt.deadlineAt.getTime();
  const targetStatus = isExpired ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED;
  const result = await submitAttemptIdempotent(db, attemptId, targetStatus, {
    reason: isExpired ? "time_expired" : "manual_submit",
  });

  return NextResponse.json({
    ok: true,
    attemptId,
    alreadySubmitted: !result.transitioned,
    submittedAt: result.submittedAt.toISOString(),
  });
}
