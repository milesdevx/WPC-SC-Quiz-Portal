import { NextResponse } from "next/server";
import { z } from "zod";
import type { AttemptEventType, Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";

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
    select: { id: true, studentId: true, status: true },
  });
  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  await db.attemptEvent.create({
    data: {
      attemptId,
      eventType: parsed.data.eventType as AttemptEventType,
      ...(parsed.data.metadata
        ? { metadataJson: parsed.data.metadata as Prisma.InputJsonValue }
        : {}),
    },
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
