import type { NextResponse } from "next/server";
import type { Role } from "@/generated/prisma/client";
import { type ApiErrorBody, apiError } from "@/lib/api-error";
import { verifyCsrfOrigin } from "./csrf";
import { getCurrentSession, type SessionInfo } from "./session";

export type ApiGuardResult =
  { session: SessionInfo; error: null } | { session: null; error: NextResponse<ApiErrorBody> };

export function checkCsrf(request: Request): NextResponse<ApiErrorBody> | null {
  if (!verifyCsrfOrigin(request)) {
    return apiError(403, "FORBIDDEN", "Invalid request origin.");
  }
  return null;
}

export async function requireApiAuth(options?: {
  allowPasswordChangePending?: boolean;
}): Promise<ApiGuardResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { session: null, error: apiError(401, "UNAUTHORIZED", "Authentication required.") };
  }
  if (session.user.mustChangePassword && !options?.allowPasswordChangePending) {
    return {
      session: null,
      error: apiError(403, "FORBIDDEN", "You must change your password before continuing."),
    };
  }
  return { session, error: null };
}

export async function requireApiRole(allowedRoles: readonly Role[]): Promise<ApiGuardResult> {
  const auth = await requireApiAuth();
  if (auth.error) return auth;
  if (!allowedRoles.includes(auth.session.user.role)) {
    return {
      session: null,
      error: apiError(403, "FORBIDDEN", "You do not have permission to perform this action."),
    };
  }
  return auth;
}
