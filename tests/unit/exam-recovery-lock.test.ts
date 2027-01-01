import { describe, expect, it, vi } from "vitest";
import { AttemptEventType, AttemptStatus, type PrismaClient } from "@/generated/prisma/client";

vi.mock("@/lib/auth/audit", () => ({
  writeAuditLog: vi.fn().mockResolvedValue(undefined),
}));

import {
  acquireOrVerifyExamSessionLock,
  CONCURRENT_EXAM_MESSAGE,
  CONCURRENT_EXAM_TITLE,
  EXAM_SESSION_LEASE_MS,
  isLeaseExpired,
  makeSessionLeaseToken,
} from "@/lib/exam-session-lock";
import { processExpiredAttempts, reconcileStaleSessionLeases } from "@/worker/jobs";

describe("Exam recovery & Block Concurrent Sessions", () => {
  it("exposes exact UI titles and messages", () => {
    expect(CONCURRENT_EXAM_TITLE).toBe("Examination Already Active");
    expect(CONCURRENT_EXAM_MESSAGE).toBe(
      "Your examination is currently active in another browser or device. Multiple simultaneous connections to the same examination are not allowed.",
    );
  });

  it("detects expired leases safely after EXAM_SESSION_LEASE_MS", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");
    const activeAt = new Date(now.getTime() - (EXAM_SESSION_LEASE_MS - 10_000));
    const staleAt = new Date(now.getTime() - (EXAM_SESSION_LEASE_MS + 5_000));
    expect(isLeaseExpired(activeAt, now)).toBe(false);
    expect(isLeaseExpired(staleAt, now)).toBe(true);
  });

  it("blocks concurrent second session when Block Concurrent Sessions is ON and lease is live", async () => {
    const prismaMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.IN_PROGRESS,
          activeSessionToken: makeSessionLeaseToken("sess-A"),
          lastActivityAt: new Date(),
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "audit-1" }),
      },
    } as unknown as PrismaClient;

    const result = await acquireOrVerifyExamSessionLock(prismaMock, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-B",
      enforceLock: true,
    });

    expect(result).toEqual({ allowed: false, reason: "CONCURRENT_ACTIVE_SESSION" });
  });

  it("recovers the same attempt after lease expiry (power failure / server restart)", async () => {
    const stale = new Date(Date.now() - EXAM_SESSION_LEASE_MS - 30_000);
    const prismaMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.IN_PROGRESS,
          activeSessionToken: makeSessionLeaseToken("sess-old"),
          lastActivityAt: stale,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      attemptEvent: {
        create: vi.fn().mockResolvedValue({ id: "evt-1" }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "audit-1" }),
      },
    } as unknown as PrismaClient;

    const result = await acquireOrVerifyExamSessionLock(prismaMock, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-new",
      enforceLock: true,
    });

    expect(result).toEqual({ allowed: true, recovered: true });
    // Ensure deadlineAt was NOT modified
    const updateCall = (prismaMock.attempt.updateMany as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0];
    expect(updateCall.data).not.toHaveProperty("deadlineAt");
    expect(updateCall.data.activeSessionToken).toBe(makeSessionLeaseToken("sess-new"));
  });

  it("immediately recovers an unfinished attempt when the previous owning session was revoked or expired", async () => {
    const prismaMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.IN_PROGRESS,
          activeSessionToken: makeSessionLeaseToken("sess-revoked"),
          lastActivityAt: new Date(), // fresh timestamp, would previously lock student out for 90s!
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: "sess-revoked",
          revokedAt: new Date(),
          expiresAt: new Date(Date.now() + 3600_000),
        }),
      },
      attemptEvent: {
        create: vi.fn().mockResolvedValue({ id: "evt-1" }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "audit-1" }),
      },
    } as unknown as PrismaClient;

    const result = await acquireOrVerifyExamSessionLock(prismaMock, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-new",
      enforceLock: true,
    });

    expect(result).toEqual({ allowed: true, recovered: true });
    const updateCall = (prismaMock.attempt.updateMany as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0];
    expect(updateCall.where.OR).toEqual(
      expect.arrayContaining([{ activeSessionToken: makeSessionLeaseToken("sess-revoked") }]),
    );
    expect(updateCall.data.activeSessionToken).toBe(makeSessionLeaseToken("sess-new"));
  });

  it("allows immediate recovery when Block Concurrent Sessions is OFF", async () => {
    const prismaMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.IN_PROGRESS,
          activeSessionToken: makeSessionLeaseToken("sess-A"),
          lastActivityAt: new Date(),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      attemptEvent: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockResolvedValue([{}, {}]),
    } as unknown as PrismaClient;

    const result = await acquireOrVerifyExamSessionLock(prismaMock, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-B",
      enforceLock: false,
    });

    expect(result).toEqual({ allowed: true, recovered: true });
  });

  it("rejects recovery for another student or already-submitted attempts", async () => {
    const otherStudentMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.IN_PROGRESS,
          activeSessionToken: null,
          lastActivityAt: new Date(),
        }),
      },
    } as unknown as PrismaClient;

    expect(
      await acquireOrVerifyExamSessionLock(otherStudentMock, {
        attemptId: "att-1",
        studentId: "stu-2",
        authSessionId: "sess-X",
      }),
    ).toEqual({ allowed: false, reason: "NOT_FOUND" });

    const submittedMock = {
      attempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: "att-1",
          studentId: "stu-1",
          quizId: "quiz-1",
          status: AttemptStatus.SUBMITTED,
          activeSessionToken: null,
          lastActivityAt: new Date(),
        }),
      },
    } as unknown as PrismaClient;

    expect(
      await acquireOrVerifyExamSessionLock(submittedMock, {
        attemptId: "att-1",
        studentId: "stu-1",
        authSessionId: "sess-1",
      }),
    ).toEqual({ allowed: false, reason: "ATTEMPT_NOT_ACTIVE" });
  });

  it("reconciles stale session leases on server restart without touching deadlineAt", async () => {
    const staleDate = new Date(Date.now() - EXAM_SESSION_LEASE_MS - 60_000);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const createEvent = vi.fn().mockResolvedValue({});
    const prismaMock = {
      attempt: {
        findMany: vi.fn().mockResolvedValue([{ id: "att-stale", lastActivityAt: staleDate }]),
        updateMany,
      },
      attemptEvent: { create: createEvent },
    } as unknown as PrismaClient;

    const released = await reconcileStaleSessionLeases(prismaMock);
    expect(released).toBe(1);
    expect(updateMany).toHaveBeenCalledOnce();
    expect(updateMany.mock.calls[0]?.[0].data).toEqual({ activeSessionToken: null });
    expect(createEvent.mock.calls[0]?.[0].data.eventType).toBe(AttemptEventType.ATTEMPT_UNLOCKED);
  });

  it("auto-submits expired attempts idempotently", async () => {
    const pastDeadline = new Date(Date.now() - 60_000);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const createEvent = vi.fn().mockResolvedValue({});
    const prismaMock = {
      attempt: {
        findMany: vi.fn().mockResolvedValue([{ id: "att-exp", deadlineAt: pastDeadline }]),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<boolean>) =>
        fn({
          attempt: { updateMany },
          attemptEvent: { create: createEvent },
        }),
      ),
    } as unknown as PrismaClient;

    const count = await processExpiredAttempts(prismaMock, 10_000);
    expect(count).toBe(1);
    expect(updateMany.mock.calls[0]?.[0].data.status).toBe(AttemptStatus.AUTO_SUBMITTED);
    expect(createEvent.mock.calls[0]?.[0].data.eventType).toBe(AttemptEventType.AUTO_SUBMITTED);
  });
});
