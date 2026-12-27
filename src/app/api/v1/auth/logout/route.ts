import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkCsrf } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  clearSessionCookie,
  getSessionFromToken,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionFromToken(token);

  if (token) {
    await revokeSessionByToken(token);
  }

  if (session) {
    await writeAuditLog({
      actorId: session.user.id,
      action: "AUTH_LOGOUT",
      entityType: "Session",
      entityId: session.sessionId,
      request,
    });
  }

  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
