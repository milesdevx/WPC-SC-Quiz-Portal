import "dotenv/config";
import { PgBoss } from "pg-boss";
import { db } from "../lib/db";
import { logger } from "../lib/logger";
import { AUTO_SUBMIT_QUEUE, DEFAULT_GRACE_MS, processExpiredAttempts } from "./jobs";

const DATABASE_URL = process.env.DATABASE_URL;
const TIMEZONE = process.env.DEFAULT_TIMEZONE ?? "Africa/Addis_Ababa";
const AUTO_SUBMIT_CRON = process.env.WORKER_AUTO_SUBMIT_CRON ?? "* * * * *";

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required to start the pg-boss worker");
}

let isShuttingDown = false;

async function main() {
  const boss = new PgBoss({
    connectionString: DATABASE_URL,
  });

  boss.on("error", (error) => {
    logger.error("pg-boss error", {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  await boss.start();
  await boss.createQueue(AUTO_SUBMIT_QUEUE);

  await boss.work(AUTO_SUBMIT_QUEUE, async (jobs) => {
    for (const job of jobs) {
      const count = await processExpiredAttempts(db, DEFAULT_GRACE_MS);
      logger.debug("Completed auto-submit job", {
        jobId: job.id,
        autoSubmittedCount: count,
      });
    }
  });

  await boss.schedule(AUTO_SUBMIT_QUEUE, AUTO_SUBMIT_CRON, {}, { tz: TIMEZONE });
  await boss.send(AUTO_SUBMIT_QUEUE, {});

  logger.info("WPC-SC Quiz Portal pg-boss worker started", {
    queue: AUTO_SUBMIT_QUEUE,
    cron: AUTO_SUBMIT_CRON,
    timezone: TIMEZONE,
    graceMs: DEFAULT_GRACE_MS,
  });

  const handleShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info("Worker shutting down", { signal });
    await boss.stop({ graceful: true, timeout: 10_000 });
    await db.$disconnect();
    process.exit(0);
  };

  process.on("SIGTERM", () => void handleShutdown("SIGTERM"));
  process.on("SIGINT", () => void handleShutdown("SIGINT"));
}

void main().catch((error) => {
  logger.error("Fatal worker startup error", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
