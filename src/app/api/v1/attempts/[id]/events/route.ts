import { NextResponse } from "next/server";
import { z } from "zod";
import type { AttemptEventType, Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { getQuizSuspiciousMonitoring } from "@/lib/quiz-review";

const uuidSchema = z.string().uuid();
const eventSchema = z.object({
  eventType: z.enum([
    "TAB_SWITCH",
    "WINDOW_BLUR",
    "FULLSCREEN_EXIT",
    "COPY_ATTEMPT",
    "PASTE_ATTEMPT",
  ]),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** Deduplication window to prevent duplicate records when visibilitychange and blur fire together. */
const DUPLICATE_EVENT_WINDOW_MS = 3_000;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: attemptId } = await context.params;
  if (!uuidSchema.safeParse(attemptId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt ID.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, quizId: true, studentId: true, status: true },
  });
  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }
  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: true, recorded: false, status: attempt.status });
  }

  // Enforce instructor's per-quiz suspicious activity monitoring setting on the server.
  // Historical records are preserved when monitoring is turned OFF.
  const monitoringEnabled = await getQuizSuspiciousMonitoring(db, attempt.quizId);
  if (!monitoringEnabled) {
    const tabSwitchCount = await db.attemptEvent.count({
      where: { attemptId, eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] } },
    });
    return NextResponse.json({
      ok: true,
      recorded: false,
      monitoringDisabled: true,
      tabSwitchCount,
    });
  }

  const now = new Date();
  const isSwitchEvent =
    parsed.data.eventType === "TAB_SWITCH" || parsed.data.eventType === "WINDOW_BLUR";

  const recentDuplicate = await db.attemptEvent.findFirst({
    where: {
      attemptId,
      eventType: isSwitchEvent
        ? { in: ["TAB_SWITCH", "WINDOW_BLUR"] }
        : (parsed.data.eventType as AttemptEventType),
      occurredAt: { gte: new Date(now.getTime() - DUPLICATE_EVENT_WINDOW_MS) },
    },
    select: { id: true, occurredAt: true },
  });

  if (recentDuplicate) {
    const tabSwitchCount = await db.attemptEvent.count({
      where: { attemptId, eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] } },
    });
    return NextResponse.json({
      ok: true,
      recorded: false,
      deduplicated: true,
      occurredAt: recentDuplicate.occurredAt.toISOString(),
      tabSwitchCount,
    });
  }

  const [created] = await db.$transaction([
    db.attemptEvent.create({
      data: {
        attemptId,
        eventType: parsed.data.eventType as AttemptEventType,
        occurredAt: now,
        ...(parsed.data.metadata
          ? { metadataJson: parsed.data.metadata as Prisma.InputJsonValue }
          : {}),
      },
      select: { id: true, occurredAt: true },
    }),
    db.attempt.update({
      where: { id: attemptId },
      data: { lastActivityAt: now },
    }),
  ]);

  const tabSwitchCount = await db.attemptEvent.count({
    where: { attemptId, eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] } },
  });

  return NextResponse.json(
    {
      ok: true,
      recorded: true,
      occurredAt: created.occurredAt.toISOString(),
      tabSwitchCount,
    },
    { status: 201 },
  );
}
