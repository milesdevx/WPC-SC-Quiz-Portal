import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { recordSystemError } from "@/lib/system-health";

export const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "wpcsc_session";
const SESSION_TTL_HOURS = Math.max(1, Number(process.env.SESSION_TTL_HOURS ?? "12"));

/**
 * An active session with activity within this window blocks concurrent logins
 * from another browser or device. After this idle period (e.g. power outage or
 * unexpectedly closed browser), login recovery is allowed automatically.
 */
export const CONCURRENT_LOGIN_IDLE_MS = 10_000;
const SESSION_TOUCH_INTERVAL_MS = 5_000;

export function extractSessionTokenFromRequest(request: Request): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;
  const prefix = `${SESSION_COOKIE_NAME}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      return value ? decodeURIComponent(value) : undefined;
    }
  }
  return undefined;
}

export interface AuthenticatedUser {
  id: string;
  role: Role;
  username: string | null;
  studentId: string | null;
  employeeId: string | null;
  email: string | null;
  fullName: string;
  fullNameAm: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  hasGlobalAccess: boolean;
  preferredLocale: string;
  divisionId: string | null;
  divisionCode: string | null;
  divisionName: string | null;
  campusId: string | null;
  campusCode: string | null;
  campusName: string | null;
  departmentId: string | null;
  headedDepartmentIds: string[];
  programId: string | null;
  levelId: string | null;
  assignedDivisionIds: string[];
  assignedCampusIds: string[];
  assignedScopes: Array<{
    divisionId: string;
    campusId: string | null;
    departmentId: string | null;
  }>;
}

export interface SessionInfo {
  sessionId: string;
  user: AuthenticatedUser;
  expiresAt: Date;
}

export type SessionLookupState =
  | { status: "active"; session: SessionInfo }
  | { status: "expired"; session: null }
  | { status: "revoked"; session: null }
  | { status: "missing"; session: null };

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
  const result = await getSessionStateFromToken(token);
  return result.status === "active" ? result.session : null;
}

export async function getSessionStateFromToken(
  token: string | undefined,
): Promise<SessionLookupState> {
  if (!token || token.length < 16) return { status: "missing", session: null };
  const tokenHash = hashToken(token);

  let session: {
    id: string;
    expiresAt: Date;
    revokedAt: Date | null;
    lastSeenAt: Date;
    user: {
      id: string;
      role: Role;
      username: string | null;
      studentId: string | null;
      employeeId: string | null;
      email: string | null;
      fullName: string;
      fullNameAm: string | null;
      status: UserStatus;
      mustChangePassword: boolean;
      hasGlobalAccess: boolean;
      preferredLocale: string;
      divisionId: string | null;
      division: { code: string; shortName: string } | null;
      campusId: string | null;
      campus: { code: string; name: string } | null;
      departmentId: string | null;
      headedDepartments: { id: string }[];
      programId: string | null;
      levelId: string | null;
      divisionAssignments: {
        divisionId: string;
        campusId: string | null;
        departmentId: string | null;
      }[];
      archivedAt: Date | null;
    };
  } | null;

  try {
    session = await db.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        lastSeenAt: true,
        user: {
          select: {
            id: true,
            role: true,
            username: true,
            studentId: true,
            employeeId: true,
            email: true,
            fullName: true,
            fullNameAm: true,
            status: true,
            mustChangePassword: true,
            hasGlobalAccess: true,
            preferredLocale: true,
            divisionId: true,
            division: { select: { code: true, shortName: true } },
            campusId: true,
            campus: { select: { code: true, name: true } },
            departmentId: true,
            headedDepartments: {
              where: { archivedAt: null },
              select: { id: true },
            },
            programId: true,
            levelId: true,
            divisionAssignments: {
              select: { divisionId: true, campusId: true, departmentId: true },
            },
            archivedAt: true,
          },
        },
      },
    });
  } catch (error) {
    recordSystemError("auth.session", error);
    throw error;
  }

  if (!session) return { status: "missing", session: null };
  if (session.revokedAt) return { status: "revoked", session: null };
  if (session.expiresAt.getTime() <= Date.now()) return { status: "expired", session: null };
  if (session.user.archivedAt || session.user.status !== "ACTIVE") {
    return { status: "revoked", session: null };
  }

  // Throttled heartbeat update so concurrent-login checks reflect live activity
  // without incurring a DB write on every request.
  const nowMs = Date.now();
  if (nowMs - session.lastSeenAt.getTime() > SESSION_TOUCH_INTERVAL_MS) {
    void db.session
      .update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(nowMs) },
      })
      .catch(() => {});
  }

  const assignedSet = new Set<string>();
  const assignedCampusSet = new Set<string>();
  const assignedScopes: Array<{
    divisionId: string;
    campusId: string | null;
    departmentId: string | null;
  }> = [];
  if (session.user.divisionId) assignedSet.add(session.user.divisionId);
  if (session.user.campusId) assignedCampusSet.add(session.user.campusId);
  for (const a of session.user.divisionAssignments) {
    assignedSet.add(a.divisionId);
    if (a.campusId) assignedCampusSet.add(a.campusId);
    assignedScopes.push({
      divisionId: a.divisionId,
      campusId: a.campusId,
      departmentId: a.departmentId,
    });
  }

  const headedSet = new Set<string>();
  if (session.user.departmentId) headedSet.add(session.user.departmentId);
  for (const d of session.user.headedDepartments) {
    headedSet.add(d.id);
  }

  return {
    status: "active",
    session: {
      sessionId: session.id,
      expiresAt: session.expiresAt,
      user: {
        id: session.user.id,
        role: session.user.role,
        username: session.user.username,
        studentId: session.user.studentId,
        employeeId: session.user.employeeId,
        email: session.user.email,
        fullName: session.user.fullName,
        fullNameAm: session.user.fullNameAm,
        status: session.user.status,
        mustChangePassword: session.user.mustChangePassword,
        hasGlobalAccess: session.user.hasGlobalAccess,
        preferredLocale: session.user.preferredLocale,
        divisionId: session.user.divisionId,
        divisionCode: session.user.division?.code ?? null,
        divisionName: session.user.division?.shortName ?? null,
        campusId: session.user.campusId,
        campusCode: session.user.campus?.code ?? null,
        campusName: session.user.campus?.name ?? null,
        departmentId: session.user.departmentId,
        headedDepartmentIds: Array.from(headedSet),
        programId: session.user.programId,
        levelId: session.user.levelId,
        assignedDivisionIds: Array.from(assignedSet),
        assignedCampusIds: Array.from(assignedCampusSet),
        assignedScopes,
      },
    },
  };
}

export async function getCurrentSession(): Promise<SessionInfo | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

export async function getCurrentSessionState(): Promise<SessionLookupState> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionStateFromToken(token);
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
