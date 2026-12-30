import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf } from "@/lib/auth/api-guard";
import { extractRequestMeta, writeAuditLog } from "@/lib/auth/audit";
import { verifyPassword } from "@/lib/auth/password";
import {
  checkRateLimit,
  isRateLimited,
  LAB_IP_FAILED_LOGIN_LIMIT,
  LAB_IP_WINDOW_MS,
  resetRateLimitKey,
} from "@/lib/auth/rate-limit";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { getLoginLockoutConfig } from "@/lib/auth/settings";
import { db } from "@/lib/db";
import { resolvePostLoginRedirect } from "@/lib/user-preferences";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username, student ID, or email"),
  password: z.string().min(1, "Enter your password"),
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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(
      parsed.error,
      "Enter your username, student ID, or email and password.",
    );
  }

  const { ipAddress, userAgent } = extractRequestMeta(request);
  const identifier = parsed.data.identifier.trim();
  const normalizedLower = identifier.toLowerCase();

  // Shared-IP limit is driven by FAILED logins only so 500 legitimate students behind
  // one lab NAT IP are never rate-limited by successful sign-ins.
  const ipFailKey = `login:ip_fail:${ipAddress ?? "unknown"}`;
  const ipCheck = isRateLimited(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, LAB_IP_WINDOW_MS);
  if (!ipCheck.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      `Too many failed sign-in attempts from this network. Try again in ${ipCheck.retryAfterSeconds}s.`,
    );
  }

  const user = await db.user.findFirst({
    where: {
      archivedAt: null,
      OR: [
        { username: { equals: identifier, mode: "insensitive" } },
        { email: normalizedLower },
        { studentId: { equals: identifier, mode: "insensitive" } },
        { employeeId: { equals: identifier, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      role: true,
      username: true,
      email: true,
      studentId: true,
      fullName: true,
      passwordHash: true,
      status: true,
      mustChangePassword: true,
      failedLoginCount: true,
      lockedUntil: true,
    },
  });

  if (!user) {
    checkRateLimit(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, LAB_IP_WINDOW_MS);
    await writeAuditLog({
      action: "AUTH_LOGIN_FAILED",
      entityType: "User",
      metaJson: { reason: "user_not_found", identifier },
      request,
    });
    return apiError(401, "UNAUTHORIZED", "Invalid username, student ID, email, or password.");
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    const minutesLeft = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000),
    );
    await writeAuditLog({
      actorId: user.id,
      action: "AUTH_LOGIN_LOCKED",
      entityType: "User",
      entityId: user.id,
      metaJson: { lockedUntil: user.lockedUntil.toISOString() },
      request,
    });
    return apiError(
      423,
      "LOCKED",
      `This account is temporarily locked. Try again in ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}.`,
    );
  }

  if (user.status === "PENDING_APPROVAL") {
    return apiError(403, "FORBIDDEN", "Your account is awaiting administrator approval.");
  }
  if (user.status !== "ACTIVE") {
    return apiError(403, "FORBIDDEN", "Your account is not active. Contact an administrator.");
  }

  const validPassword = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!validPassword) {
    checkRateLimit(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, LAB_IP_WINDOW_MS);
    const { maxFailedAttempts, lockoutMinutes } = await getLoginLockoutConfig();
    const nextFailedCount = user.failedLoginCount + 1;
    const shouldLock = nextFailedCount >= maxFailedAttempts;
    const lockedUntil = shouldLock ? new Date(Date.now() + lockoutMinutes * 60_000) : null;

    await db.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: nextFailedCount,
        ...(lockedUntil ? { lockedUntil } : {}),
      },
    });

    await writeAuditLog({
      actorId: user.id,
      action: shouldLock ? "AUTH_ACCOUNT_LOCKED" : "AUTH_LOGIN_FAILED",
      entityType: "User",
      entityId: user.id,
      metaJson: {
        reason: "invalid_password",
        failedLoginCount: nextFailedCount,
        ...(lockedUntil ? { lockedUntil: lockedUntil.toISOString() } : {}),
      },
      request,
    });

    if (shouldLock) {
      return apiError(
        423,
        "LOCKED",
        `Too many failed attempts. This account is locked for ${lockoutMinutes} minutes.`,
      );
    }

    return apiError(401, "UNAUTHORIZED", "Invalid username, student ID, email, or password.");
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: now,
    },
  });

  resetRateLimitKey(`login:account:${user.id}`);

  const session = await createSession(user.id, { ipAddress, userAgent });

  await writeAuditLog({
    actorId: user.id,
    action: "AUTH_LOGIN_SUCCEEDED",
    entityType: "Session",
    entityId: session.sessionId,
    metaJson: { role: user.role },
    request,
  });

  const redirectTo = await resolvePostLoginRedirect({
    prisma: db,
    userId: user.id,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  });
  const response = NextResponse.json({
    user: {
      id: user.id,
      role: user.role,
      fullName: user.fullName,
      email: user.email,
      studentId: user.studentId,
      mustChangePassword: user.mustChangePassword,
    },
    redirectTo,
  });

  setSessionCookie(response, session.token, session.expiresAt, request);
  return response;
}
