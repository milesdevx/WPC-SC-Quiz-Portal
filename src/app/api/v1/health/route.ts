import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        status: "ok",
        service: "wpc-sc-quiz-portal",
        timestamp: new Date().toISOString(),
        database: {
          status: "connected",
          latencyMs: Date.now() - startedAt,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    logger.error("Health check database failure", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      {
        status: "degraded",
        service: "wpc-sc-quiz-portal",
        timestamp: new Date().toISOString(),
        database: {
          status: "disconnected",
        },
      },
      { status: 503 },
    );
  }
}
