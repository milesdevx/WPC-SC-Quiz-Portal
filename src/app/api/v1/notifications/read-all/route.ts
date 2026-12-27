import { NextResponse } from "next/server";
import { checkCsrf, requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  await db.notification.updateMany({
    where: { userId: auth.session.user.id, readAt: null },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
