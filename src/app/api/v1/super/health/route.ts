import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { getCurrentSession } from "@/lib/auth/session";
import { getDetailedSystemHealth } from "@/lib/system-health";

export const dynamic = "force-dynamic";

export async function GET() {
  let session: Awaited<ReturnType<typeof getCurrentSession>>;
  try {
    session = await getCurrentSession();
  } catch {
    return apiError(503, "SERVICE_UNAVAILABLE", "Database unavailable while checking session.");
  }

  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  if (session.user.role !== "SUPERADMIN") {
    return apiError(403, "FORBIDDEN", "Only SUPERADMIN can access system health diagnostics.");
  }

  const health = await getDetailedSystemHealth();
  return NextResponse.json(health, { status: health.status === "ok" ? 200 : 503 });
}
