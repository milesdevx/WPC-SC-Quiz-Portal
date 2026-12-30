import { NextResponse } from "next/server";
import { checkDatabaseHealth, getUptimeSeconds } from "@/lib/system-health";

export const dynamic = "force-dynamic";

export async function GET() {
  const dbHealth = await checkDatabaseHealth();
  const isHealthy = dbHealth.status === "connected";

  return NextResponse.json(
    {
      status: isHealthy ? "ok" : "degraded",
      service: "wpc-sc-quiz-portal",
      timestamp: new Date().toISOString(),
      uptimeSeconds: getUptimeSeconds(),
      database: isHealthy
        ? {
            status: "connected",
            latencyMs: dbHealth.latencyMs,
          }
        : {
            status: "disconnected",
            errorCode: dbHealth.error?.code ?? "UNKNOWN",
            errorTitle: dbHealth.error?.title ?? "Database unavailable",
          },
    },
    { status: isHealthy ? 200 : 503 },
  );
}
