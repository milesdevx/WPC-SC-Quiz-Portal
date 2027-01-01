import { AttemptEventType, AttemptStatus, type PrismaClient } from "@/generated/prisma/client";
import { EXAM_SESSION_LEASE_MS } from "@/lib/exam-session-lock";
import { logger } from "@/lib/logger";

export const AUTO_SUBMIT_QUEUE = "auto-submit-expired-attempts";
export const DEFAULT_GRACE_MS = 10_000;

/**
 * Clears expired session leases on IN_PROGRESS attempts after a power failure,
 * crash, or server restart so students can safely recover the same attempt.
 * Never modifies deadlineAt, status, or saved answers.
 */
export async function reconcileStaleSessionLeases(
  prisma: PrismaClient,
  leaseMs = EXAM_SESSION_LEASE_MS,
): Promise<number> {
  const cutoff = new Date(Date.now() - leaseMs);

  const stale = await prisma.attempt.findMany({
    where: {
      status: AttemptStatus.IN_PROGRESS,
      activeSessionToken: { not: null },
      lastActivityAt: { lt: cutoff },
    },
    select: { id: true, lastActivityAt: true },
    take: 500,
  });

  if (stale.length === 0) return 0;

  let releasedCount = 0;
  for (const attempt of stale) {
    const res = await prisma.attempt.updateMany({
      where: {
        id: attempt.id,
        status: AttemptStatus.IN_PROGRESS,
        lastActivityAt: { lt: cutoff },
        activeSessionToken: { not: null },
      },
      data: { activeSessionToken: null },
    });
    if (res.count === 1) {
      releasedCount += 1;
      await prisma.attemptEvent
        .create({
          data: {
            attemptId: attempt.id,
            eventType: AttemptEventType.ATTEMPT_UNLOCKED,
            metadataJson: {
              reason: "stale_lease_reconciled",
              lastActivityAt: attempt.lastActivityAt.toISOString(),
            },
          },
        })
        .catch(() => {});
    }
  }

  if (releasedCount > 0) {
    logger.info("Reconciled stale exam session leases", { count: releasedCount });
  }
  return releasedCount;
}

/**
 * Deletes only long-expired or long-revoked Session rows (default: > 7 days old)
 * to keep indexes fast without ever affecting active sessions, attempts, answers,
 * results, or audit logs.
 */
export async function cleanupExpiredSessions(
  prisma: PrismaClient,
  retentionDays = 7,
): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
  const result = await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { not: null, lt: cutoff } }],
    },
  });
  if (result.count > 0) {
    logger.info("Cleaned up expired/revoked auth sessions", {
      deletedCount: result.count,
      retentionDays,
    });
  }
  return result.count;
}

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
            deadlineAt: { lt: cutoff },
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
