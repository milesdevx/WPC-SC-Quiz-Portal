import { AttemptEventType, AttemptStatus, type PrismaClient } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";

export const AUTO_SUBMIT_QUEUE = "auto-submit-expired-attempts";
export const DEFAULT_GRACE_MS = 10_000;

export async function processExpiredAttempts(
  prisma: PrismaClient,
  graceMs = DEFAULT_GRACE_MS,
): Promise<number> {
  const cutoff = new Date(Date.now() - graceMs);

  const expired = await prisma.attempt.findMany({
    where: {
      status: AttemptStatus.IN_PROGRESS,
      deadlineAt: { lt: cutoff },
    },
    select: { id: true, deadlineAt: true },
    take: 100,
    orderBy: { deadlineAt: "asc" },
  });

  if (expired.length === 0) {
    return 0;
  }

  let submittedCount = 0;

  for (const attempt of expired) {
    try {
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.attempt.updateMany({
          where: {
            id: attempt.id,
            status: AttemptStatus.IN_PROGRESS,
          },
          data: {
            status: AttemptStatus.AUTO_SUBMITTED,
            submittedAt: new Date(),
          },
        });

        if (result.count === 1) {
          await tx.attemptEvent.create({
            data: {
              attemptId: attempt.id,
              eventType: AttemptEventType.AUTO_SUBMITTED,
              metadataJson: {
                reason: "deadline_expired",
                deadlineAt: attempt.deadlineAt.toISOString(),
              },
            },
          });
          return true;
        }
        return false;
      });

      if (updated) {
        submittedCount += 1;
      }
    } catch (error) {
      logger.error("Failed to auto-submit expired attempt", {
        attemptId: attempt.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (submittedCount > 0) {
    logger.info("Auto-submitted expired attempts", { count: submittedCount });
  }

  return submittedCount;
}
