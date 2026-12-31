import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptStatus } from "@/generated/prisma/client";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { extractRequestMeta } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { CONCURRENT_EXAM_MESSAGE, makeSessionLeaseToken } from "@/lib/exam-session-lock";
import { getQuizLockSingleSession } from "@/lib/quiz-review";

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
    select: {
      id: true,
      quizId: true,
      studentId: true,
      status: true,
      deadlineAt: true,
      activeSessionToken: true,
    },
  });

  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot access another student's attempt.");
  }

  const now = new Date();
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    return NextResponse.json({
      ok: false,
      status: attempt.status,
      serverNow: now.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
    });
  }

  const leaseToken = makeSessionLeaseToken(auth.session.sessionId);
  const enforceLock = await getQuizLockSingleSession(db, attempt.quizId);

  if (enforceLock && attempt.activeSessionToken && attempt.activeSessionToken !== leaseToken) {
    return apiError(409, "CONFLICT", CONCURRENT_EXAM_MESSAGE);
  }

  const { ipAddress, userAgent } = extractRequestMeta(request);
  await db.attempt.update({
    where: { id: attemptId },
    data: {
      activeSessionToken: leaseToken,
      lastActivityAt: now,
      ipAddress,
      userAgent,
    },
  });

  return NextResponse.json({
    ok: true,
    status: attempt.status,
    serverNow: now.toISOString(),
    deadlineAt: attempt.deadlineAt.toISOString(),
  });
}
