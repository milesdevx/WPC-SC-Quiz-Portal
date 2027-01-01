import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptStatus } from "@/generated/prisma/client";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { extractRequestMeta } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import {
  acquireOrVerifyExamSessionLock,
  CONCURRENT_EXAM_MESSAGE,
  EXAM_SESSION_LEASE_MS,
} from "@/lib/exam-session-lock";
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

  const enforceLock = await getQuizLockSingleSession(db, attempt.quizId);
  const { ipAddress, userAgent } = extractRequestMeta(request);

  const lockResult = await acquireOrVerifyExamSessionLock(db, {
    attemptId,
    studentId: auth.session.user.id,
    authSessionId: auth.session.sessionId,
    ipAddress,
    userAgent,
    enforceLock,
    request,
  });

  if (!lockResult.allowed) {
    if (lockResult.reason === "CONCURRENT_ACTIVE_SESSION") {
      return apiError(409, "CONFLICT", CONCURRENT_EXAM_MESSAGE);
    }
    return NextResponse.json({
      ok: false,
      status: attempt.status,
      serverNow: now.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
    });
  }

  // Keep the auth session marked active while the student is taking an exam.
  void db.session
    .update({
      where: { id: auth.session.sessionId },
      data: { lastSeenAt: now },
    })
    .catch(() => {});

  return NextResponse.json({
    ok: true,
    recovered: lockResult.recovered,
    status: attempt.status,
    serverNow: now.toISOString(),
    deadlineAt: attempt.deadlineAt.toISOString(),
    leaseExpiresAt: new Date(now.getTime() + EXAM_SESSION_LEASE_MS).toISOString(),
  });
}
