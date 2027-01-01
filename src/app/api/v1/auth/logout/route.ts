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
import { db } from "@/lib/db";
import { makeSessionLeaseToken } from "@/lib/exam-session-lock";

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
    // Release any unfinished exam attempt lease held by this session so the student
    // can immediately log back in and resume without waiting for the 90s lease expiry.
    await db.attempt
      .updateMany({
        where: {
          studentId: session.user.id,
          status: "IN_PROGRESS",
          activeSessionToken: makeSessionLeaseToken(session.sessionId),
        },
        data: { activeSessionToken: null },
      })
      .catch(() => {});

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
