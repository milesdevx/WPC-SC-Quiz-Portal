import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import {
  ACCOUNT_RESET_LIMIT,
  ACCOUNT_RESET_WINDOW_MS,
  checkRateLimit,
} from "@/lib/auth/rate-limit";
import { hashToken, revokeAllUserSessions } from "@/lib/auth/session";
import { db } from "@/lib/db";

const resetSchema = z
  .object({
    identifier: z.string().trim().min(1, "Enter your student ID or email"),
    code: z
      .string()
      .trim()
      .min(6, "Enter the one-time reset code")
      .max(32, "Reset code is too long"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error, "Check your reset details.");
  }

  const identifier = parsed.data.identifier.trim();
  const limit = checkRateLimit(
    `reset:${identifier.toLowerCase()}`,
    ACCOUNT_RESET_LIMIT,
    ACCOUNT_RESET_WINDOW_MS,
  );
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      `Too many reset attempts. Try again in ${limit.retryAfterSeconds}s.`,
    );
  }

  const user = await db.user.findFirst({
    where: {
      archivedAt: null,
      OR: [
        { username: { equals: identifier, mode: "insensitive" } },
        { email: identifier.toLowerCase() },
        { studentId: { equals: identifier, mode: "insensitive" } },
        { employeeId: { equals: identifier, mode: "insensitive" } },
      ],
    },
    select: { id: true, status: true },
  });

  if (!user) {
    return apiError(400, "BAD_REQUEST", "Invalid reset code or account identifier.");
  }

  const normalizedCode = parsed.data.code.replace(/\s+/g, "").toUpperCase();
  const codeHash = hashToken(normalizedCode);

  const tokenRecord = await db.passwordResetToken.findFirst({
    where: {
      userId: user.id,
      codeHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!tokenRecord) {
    await writeAuditLog({
      actorId: user.id,
      action: "AUTH_PASSWORD_RESET_FAILED",
      entityType: "User",
      entityId: user.id,
      metaJson: { reason: "invalid_or_expired_code" },
      request,
    });
    return apiError(400, "BAD_REQUEST", "Invalid or expired reset code.");
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);

  await db.$transaction([
    db.passwordResetToken.update({
      where: { id: tokenRecord.id },
      data: { usedAt: new Date() },
    }),
    db.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    }),
  ]);

  await revokeAllUserSessions(user.id);

  await writeAuditLog({
    actorId: user.id,
    action: "AUTH_PASSWORD_RESET_COMPLETED",
    entityType: "User",
    entityId: user.id,
    metaJson: { resetTokenId: tokenRecord.id },
    request,
  });

  return NextResponse.json({ ok: true });
}
