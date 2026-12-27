import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";

export async function GET() {
  const auth = await requireApiAuth({ allowPasswordChangePending: true });
  if (auth.error) return auth.error;

  return NextResponse.json({ user: auth.session.user });
}
