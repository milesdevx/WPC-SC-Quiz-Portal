import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiAuth } from "@/lib/auth/api-guard";
import { extractRequestMeta, writeAuditLog } from "@/lib/auth/audit";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/auth/password";
import {
  createSession,
  revokeAllUserSessions,
  roleHomePath,
  setSessionCookie,
} from "@/lib/auth/session";
import { db } from "@/lib/db";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ["newPassword"],
    message: "New password must be different from the current password",
  });

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth({ allowPasswordChangePending: true });
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error, "Check your password entries.");
  }

  const user = await db.user.findUnique({
    where: { id: auth.session.user.id },
    select: { id: true, passwordHash: true, role: true },
  });
  if (!user) {
    return apiError(404, "NOT_FOUND", "User account not found.");
  }

  const valid = await verifyPassword(user.passwordHash, parsed.data.currentPassword);
  if (!valid) {
    return apiError(400, "VALIDATION_ERROR", "Current password is incorrect.", {
      currentPassword: ["Current password is incorrect."],
    });
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: newHash,
      mustChangePassword: false,
    },
  });

  // Revoke ALL old sessions (including the current token) and rotate to a fresh session
  // to prevent session fixation after a credential change.
  await revokeAllUserSessions(user.id);
  const { ipAddress, userAgent } = extractRequestMeta(request);
  const rotatedSession = await createSession(user.id, { ipAddress, userAgent });

  await writeAuditLog({
    actorId: user.id,
    action: "AUTH_PASSWORD_CHANGED",
    entityType: "User",
    entityId: user.id,
    metaJson: { sessionRotated: true, newSessionId: rotatedSession.sessionId },
    request,
  });

  const response = NextResponse.json({
    ok: true,
    redirectTo: roleHomePath(user.role),
  });
  setSessionCookie(response, rotatedSession.token, rotatedSession.expiresAt, request);
  return response;
}
