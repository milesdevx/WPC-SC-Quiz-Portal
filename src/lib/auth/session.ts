import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "wpcsc_session";
const SESSION_TTL_HOURS = Math.max(1, Number(process.env.SESSION_TTL_HOURS ?? "12"));

export interface AuthenticatedUser {
  id: string;
  role: Role;
  studentId: string | null;
  employeeId: string | null;
  email: string | null;
  fullName: string;
  fullNameAm: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  preferredLocale: string;
  departmentId: string | null;
}

export interface SessionInfo {
  sessionId: string;
  user: AuthenticatedUser;
  expiresAt: Date;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function shouldUseSecureCookie(request?: Request): boolean {
  if (request) {
    const forwardedProto = request.headers.get("x-forwarded-proto");
    if (forwardedProto) {
      return forwardedProto.split(",")[0]?.trim() === "https";
    }
    try {
      const url = new URL(request.url);
      if (url.protocol === "https:") return true;
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return false;
    } catch {
      // fall through to APP_URL check
    }
  }
  const appUrl = process.env.APP_URL ?? "";
  return appUrl.startsWith("https://") && process.env.NODE_ENV === "production";
}

export function roleHomePath(role: Role): string {
  switch (role) {
    case "SUPERADMIN":
      return "/super/settings";
    case "ADMIN":
      return "/admin";
    case "DEPT_HEAD":
      return "/head";
    case "INSTRUCTOR":
      return "/teach";
    case "STUDENT":
      return "/student";
  }
}

export function roleLabel(role: Role): string {
  switch (role) {
    case "SUPERADMIN":
      return "Super Administrator";
    case "ADMIN":
      return "Administrator";
    case "DEPT_HEAD":
      return "Department Head";
    case "INSTRUCTOR":
      return "Instructor";
    case "STUDENT":
      return "Student";
  }
}

export async function createSession(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateOpaqueToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000);

  const session = await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress: meta?.ipAddress?.slice(0, 64) ?? null,
      userAgent: meta?.userAgent?.slice(0, 512) ?? null,
    },
    select: { id: true, expiresAt: true },
  });

  return { token, sessionId: session.id, expiresAt: session.expiresAt };
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date,
  request?: Request,
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: shouldUseSecureCookie(request),
  });
}

export function clearSessionCookie(response: NextResponse, request?: Request): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(request),
  });
}

export async function getSessionFromToken(token: string | undefined): Promise<SessionInfo | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = hashToken(token);

  const session = await db.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          role: true,
          studentId: true,
          employeeId: true,
          email: true,
          fullName: true,
          fullNameAm: true,
          status: true,
          mustChangePassword: true,
          preferredLocale: true,
          departmentId: true,
          archivedAt: true,
        },
      },
    },
  });

  if (!session || session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (session.user.archivedAt || session.user.status !== "ACTIVE") return null;

  return {
    sessionId: session.id,
    expiresAt: session.expiresAt,
    user: {
      id: session.user.id,
      role: session.user.role,
      studentId: session.user.studentId,
      employeeId: session.user.employeeId,
      email: session.user.email,
      fullName: session.user.fullName,
      fullNameAm: session.user.fullNameAm,
      status: session.user.status,
      mustChangePassword: session.user.mustChangePassword,
      preferredLocale: session.user.preferredLocale,
      departmentId: session.user.departmentId,
    },
  };
}

export async function getCurrentSession(): Promise<SessionInfo | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeSessionByToken(token: string | undefined): Promise<void> {
  if (!token) return;
  const tokenHash = hashToken(token);
  await db.session.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(
  userId: string,
  exceptSessionId?: string,
): Promise<void> {
  await db.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
