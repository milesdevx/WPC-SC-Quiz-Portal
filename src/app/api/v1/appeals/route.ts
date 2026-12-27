import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";

const createAppealSchema = z.object({
  resultId: z.string().uuid(),
  message: z.string().trim().min(5, "Explain what should be reviewed").max(1500),
});

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = createAppealSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const result = await db.result.findUnique({
    where: { id: parsed.data.resultId },
    select: { id: true, studentId: true, releasedAt: true },
  });
  if (!result || result.studentId !== auth.session.user.id) {
    return apiError(404, "NOT_FOUND", "Result not found.");
  }
  if (!result.releasedAt) {
    return apiError(403, "FORBIDDEN", "Results have not been released yet.");
  }

  const appeal = await db.appeal.create({
    data: {
      resultId: result.id,
      studentId: auth.session.user.id,
      message: parsed.data.message,
      status: "OPEN",
    },
    select: { id: true, status: true, message: true, createdAt: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "APPEAL_SUBMITTED",
    entityType: "Appeal",
    entityId: appeal.id,
    metaJson: { resultId: result.id },
    request,
  });

  return NextResponse.json({ item: appeal }, { status: 201 });
}
