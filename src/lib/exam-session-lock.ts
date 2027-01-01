import { AttemptEventType, AttemptStatus, type PrismaClient } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/auth/audit";

/**
 * Duration without a heartbeat or answer save before an active exam session lease
 * is considered abandoned/expired (e.g. after a power failure, browser crash, or
 * unexpected server restart).
 */
export const EXAM_SESSION_LEASE_MS = 90_000;
export const EXAM_HEARTBEAT_INTERVAL_MS = 25_000;

export const CONCURRENT_EXAM_TITLE = "Examination Already Active";
export const CONCURRENT_EXAM_MESSAGE =
  "Your examination is currently active in another browser or device. Multiple simultaneous connections to the same examination are not allowed.";

const LEASE_PREFIX = "lease:";

export function makeSessionLeaseToken(authSessionId: string): string {
  return `${LEASE_PREFIX}${authSessionId}`;
}

export function extractAuthSessionIdFromLease(token: string | null | undefined): string | null {
  if (!token?.startsWith(LEASE_PREFIX)) return null;
  const id = token.slice(LEASE_PREFIX.length).trim();
  return id.length > 0 ? id : null;
}

export function isLeaseExpired(lastActivityAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastActivityAt.getTime() > EXAM_SESSION_LEASE_MS;
}

/**
 * Checks whether the auth Session that owns an existing exam lease is still genuinely alive.
 * Returns false if the session was logged out (revoked), expired, or deleted — allowing
 * the student to immediately recover their unfinished attempt without waiting 90s.
 */
export async function isLeaseOwnerSessionActive(
  prisma: Pick<PrismaClient, "session">,
  activeSessionToken: string | null | undefined,
  now: Date = new Date(),
): Promise<boolean> {
  const ownerSessionId = extractAuthSessionIdFromLease(activeSessionToken);
  if (!ownerSessionId) return false;
  if (!prisma.session?.findUnique) return true;

  const owner = await prisma.session.findUnique({
    where: { id: ownerSessionId },
    select: { id: true, revokedAt: true, expiresAt: true },
  });
  if (!owner) return false;
  if (owner.revokedAt !== null) return false;
  if (owner.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export type AcquireLockResult =
  | { allowed: true; recovered: boolean }
  | { allowed: false; reason: "CONCURRENT_ACTIVE_SESSION" | "ATTEMPT_NOT_ACTIVE" | "NOT_FOUND" };

/**
 * Atomically acquire or verify the exclusive session lease for an active exam attempt.
 * - First login (null token) -> acquires lease.
 * - Same authenticated session -> refreshes lease.
 * - Expired lease (> EXAM_SESSION_LEASE_MS idle, e.g. power outage / server restart)
 *   -> safely recovers the same attempt without creating a new attempt or resetting deadlineAt.
 * - Different active session with live lease -> blocks concurrent access and logs audit event.
 */
export async function acquireOrVerifyExamSessionLock(
  prisma: PrismaClient,
  input: {
    attemptId: string;
    studentId: string;
    authSessionId: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    enforceLock?: boolean;
    request?: Request;
  },
): Promise<AcquireLockResult> {
  const now = new Date();
  const leaseToken = makeSessionLeaseToken(input.authSessionId);
  const expiredBefore = new Date(now.getTime() - EXAM_SESSION_LEASE_MS);

  const attempt = await prisma.attempt.findUnique({
    where: { id: input.attemptId },
    select: {
      id: true,
      studentId: true,
      quizId: true,
      status: true,
      activeSessionToken: true,
      lastActivityAt: true,
    },
  });

  if (!attempt || attempt.studentId !== input.studentId) {
    return { allowed: false, reason: "NOT_FOUND" };
  }
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    return { allowed: false, reason: "ATTEMPT_NOT_ACTIVE" };
  }

  // Case 1: Caller already owns the active lease (refresh timestamp).
  if (attempt.activeSessionToken === leaseToken) {
    await prisma.attempt.update({
      where: { id: attempt.id },
      data: {
        lastActivityAt: now,
        ...(input.ipAddress !== undefined ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
      },
    });
    return { allowed: true, recovered: false };
  }

  // Case 2: Enforce exclusive lock using an atomic conditional UPDATE.
  // Allows immediate acquisition when:
  // - attempt is unlocked (null),
  // - already owned by this auth session,
  // - previous lease expired (> 90s idle after power cut / crash / restart), OR
  // - previous owning auth session was logged out, revoked, expired, or deleted.
  const enforce = input.enforceLock ?? true;
  if (enforce) {
    const previousToken = attempt.activeSessionToken;
    let ownerSessionEnded = false;
    if (previousToken && previousToken !== leaseToken) {
      ownerSessionEnded = !(await isLeaseOwnerSessionActive(prisma, previousToken, now));
    }

    const claimed = await prisma.attempt.updateMany({
      where: {
        id: attempt.id,
        studentId: input.studentId,
        status: AttemptStatus.IN_PROGRESS,
        OR: [
          { activeSessionToken: null },
          { activeSessionToken: leaseToken },
          { lastActivityAt: { lt: expiredBefore } },
          ...(ownerSessionEnded && previousToken ? [{ activeSessionToken: previousToken }] : []),
        ],
      },
      data: {
        activeSessionToken: leaseToken,
        lastActivityAt: now,
        ...(input.ipAddress !== undefined ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
      },
    });

    if (claimed.count === 1) {
      const wasRecovered = previousToken !== null;
      if (wasRecovered) {
        await prisma.attemptEvent
          .create({
            data: {
              attemptId: attempt.id,
              eventType: AttemptEventType.SESSION_TAKEOVER,
              metadataJson: {
                reason: ownerSessionEnded ? "previous_session_ended" : "lease_expired_recovery",
              },
            },
          })
          .catch(() => {});

        await writeAuditLog({
          actorId: input.studentId,
          action: "EXAM_RECOVERED_AFTER_LEASE_EXPIRED",
          entityType: "Attempt",
          entityId: attempt.id,
          metaJson: {
            quizId: attempt.quizId,
            reason: ownerSessionEnded ? "previous_session_ended" : "lease_expired_recovery",
          },
          request: input.request,
        }).catch(() => {});
      }
      return { allowed: true, recovered: wasRecovered };
    }

    // Blocked: another valid, unexpired session currently owns this attempt.
    await writeAuditLog({
      actorId: input.studentId,
      action: "EXAM_CONCURRENT_ACCESS_BLOCKED",
      entityType: "Attempt",
      entityId: attempt.id,
      metaJson: { quizId: attempt.quizId },
      request: input.request,
    }).catch(() => {});

    return { allowed: false, reason: "CONCURRENT_ACTIVE_SESSION" };
  }

  // Case 3: Single-session lock disabled by instructor -> allow takeover and record event.
  await prisma.$transaction([
    prisma.attempt.update({
      where: { id: attempt.id },
      data: {
        activeSessionToken: leaseToken,
        lastActivityAt: now,
        ...(input.ipAddress !== undefined ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
      },
    }),
    prisma.attemptEvent.create({
      data: {
        attemptId: attempt.id,
        eventType: AttemptEventType.SESSION_TAKEOVER,
        metadataJson: { reason: "resumed_or_taken_over" },
      },
    }),
  ]);

  return { allowed: true, recovered: attempt.activeSessionToken !== null };
}
