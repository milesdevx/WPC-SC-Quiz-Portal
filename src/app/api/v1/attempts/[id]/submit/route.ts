import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { submitAttemptIdempotent } from "@/lib/exam-engine";

const uuidSchema = z.string().uuid();
const submitBodySchema = z.object({
  confirmed: z.boolean().optional(),
  mode: z.enum(["manual", "auto_expire"]).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: attemptId } = await context.params;
  if (!uuidSchema.safeParse(attemptId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt ID.");
  }

  let parsedBody: z.infer<typeof submitBodySchema> = {};
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const raw: unknown = await request.json();
      const parsed = submitBodySchema.safeParse(raw);
      if (!parsed.success) return zodValidationError(parsed.error);
      parsedBody = parsed.data;
    } catch {
      return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
    }
  }

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, studentId: true, status: true, deadlineAt: true, submittedAt: true },
  });
  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot submit another student's attempt.");
  }

  const now = new Date();

  // Already finalized: idempotent success without creating duplicate submissions.
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    return NextResponse.json({
      ok: true,
      attemptId,
      alreadySubmitted: true,
      status: attempt.status,
      submittedAt: (attempt.submittedAt ?? now).toISOString(),
    });
  }

  const isExpired = now.getTime() >= attempt.deadlineAt.getTime();
  const mode = parsedBody.mode ?? "manual";

  // Auto-submission is strictly permitted ONLY after the server-authoritative deadline has passed.
  if (mode === "auto_expire" && !isExpired) {
    return NextResponse.json(
      {
        error: {
          code: "DEADLINE_NOT_REACHED",
          message: "The examination deadline has not been reached yet.",
        },
        serverNow: now.toISOString(),
        deadlineAt: attempt.deadlineAt.toISOString(),
        remainingMs: Math.max(0, attempt.deadlineAt.getTime() - now.getTime()),
      },
      { status: 409 },
    );
  }

  // Manual submission before the deadline requires explicit confirmation.
  if (mode === "manual" && !isExpired && parsedBody.confirmed !== true) {
    return NextResponse.json(
      {
        error: {
          code: "CONFIRMATION_REQUIRED",
          message: "Please explicitly confirm submission before finalizing your examination.",
        },
      },
      { status: 400 },
    );
  }

  const targetStatus = isExpired ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED;
  const result = await submitAttemptIdempotent(
    db,
    attemptId,
    targetStatus,
    {
      reason: isExpired ? "time_expired" : "manual_submit",
    },
    mode === "auto_expire" ? { requireDeadlinePassedAt: now } : undefined,
  );

  // Guard against race condition where instructor extended deadline mid-request.
  if (result.deadlineNotReached) {
    const latest = await db.attempt.findUnique({
      where: { id: attemptId },
      select: { deadlineAt: true },
    });
    const latestNow = new Date();
    const latestDeadline = latest?.deadlineAt ?? attempt.deadlineAt;
    return NextResponse.json(
      {
        error: {
          code: "DEADLINE_NOT_REACHED",
          message: "The examination deadline has been extended and has not expired yet.",
        },
        serverNow: latestNow.toISOString(),
        deadlineAt: latestDeadline.toISOString(),
        remainingMs: Math.max(0, latestDeadline.getTime() - latestNow.getTime()),
      },
      { status: 409 },
    );
  }

  return NextResponse.json({
    ok: true,
    attemptId,
    alreadySubmitted: !result.transitioned,
    status: result.status,
    submittedAt: result.submittedAt.toISOString(),
  });
}
