import { describe, expect, it, vi } from "vitest";
import {
  acquireOrVerifyExamSessionLock,
  CONCURRENT_EXAM_MESSAGE,
  CONCURRENT_EXAM_TITLE,
  EXAM_SESSION_LEASE_MS,
  isLeaseExpired,
  makeSessionLeaseToken,
} from "@/lib/exam-session-lock";

vi.mock("@/lib/auth/audit", () => ({
  writeAuditLog: vi.fn(async () => {}),
}));

function makeMockPrisma(
  attempt: {
    id: string;
    studentId: string;
    quizId: string;
    status: string;
    activeSessionToken: string | null;
    lastActivityAt: Date;
  } | null,
  updateManyCount = 1,
) {
  return {
    attempt: {
      findUnique: vi.fn(async () => attempt),
      update: vi.fn(async () => attempt),
      updateMany: vi.fn(async () => ({ count: updateManyCount })),
    },
    attemptEvent: {
      create: vi.fn(async () => ({})),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  } as unknown as Parameters<typeof acquireOrVerifyExamSessionLock>[0];
}

describe("exam-session-lock", () => {
  it("exports exact concurrent examination messages", () => {
    expect(CONCURRENT_EXAM_TITLE).toBe("Examination Already Active");
    expect(CONCURRENT_EXAM_MESSAGE).toBe(
      "Your examination is currently active in another browser or device. Multiple simultaneous connections to the same examination are not allowed.",
    );
  });

  it("detects expired leases correctly", () => {
    const now = new Date();
    const fresh = new Date(now.getTime() - EXAM_SESSION_LEASE_MS + 10_000);
    const stale = new Date(now.getTime() - EXAM_SESSION_LEASE_MS - 5_000);
    expect(isLeaseExpired(fresh, now)).toBe(false);
    expect(isLeaseExpired(stale, now)).toBe(true);
  });

  it("allows first login on an unlocked attempt", async () => {
    const prisma = makeMockPrisma(
      {
        id: "att-1",
        studentId: "stu-1",
        quizId: "quiz-1",
        status: "IN_PROGRESS",
        activeSessionToken: null,
        lastActivityAt: new Date(),
      },
      1,
    );
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-a",
    });
    expect(result).toEqual({ allowed: true, recovered: false });
  });

  it("allows the same student in the same active session", async () => {
    const prisma = makeMockPrisma({
      id: "att-1",
      studentId: "stu-1",
      quizId: "quiz-1",
      status: "IN_PROGRESS",
      activeSessionToken: makeSessionLeaseToken("sess-a"),
      lastActivityAt: new Date(),
    });
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-a",
    });
    expect(result).toEqual({ allowed: true, recovered: false });
  });

  it("blocks a different device while the original session lease is active", async () => {
    const prisma = makeMockPrisma(
      {
        id: "att-1",
        studentId: "stu-1",
        quizId: "quiz-1",
        status: "IN_PROGRESS",
        activeSessionToken: makeSessionLeaseToken("sess-a"),
        lastActivityAt: new Date(),
      },
      0, // atomic updateMany rejects because lease is still fresh
    );
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-b",
    });
    expect(result).toEqual({ allowed: false, reason: "CONCURRENT_ACTIVE_SESSION" });
  });

  it("recovers safely when the previous lease expired after a power failure", async () => {
    const prisma = makeMockPrisma(
      {
        id: "att-1",
        studentId: "stu-1",
        quizId: "quiz-1",
        status: "IN_PROGRESS",
        activeSessionToken: makeSessionLeaseToken("sess-old"),
        lastActivityAt: new Date(Date.now() - EXAM_SESSION_LEASE_MS - 30_000),
      },
      1, // atomic updateMany claims expired lease
    );
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-new",
    });
    expect(result).toEqual({ allowed: true, recovered: true });
  });

  it("denies access to already submitted attempts", async () => {
    const prisma = makeMockPrisma({
      id: "att-1",
      studentId: "stu-1",
      quizId: "quiz-1",
      status: "SUBMITTED",
      activeSessionToken: null,
      lastActivityAt: new Date(),
    });
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-1",
      authSessionId: "sess-a",
    });
    expect(result).toEqual({ allowed: false, reason: "ATTEMPT_NOT_ACTIVE" });
  });

  it("denies access to another student's attempt", async () => {
    const prisma = makeMockPrisma({
      id: "att-1",
      studentId: "stu-1",
      quizId: "quiz-1",
      status: "IN_PROGRESS",
      activeSessionToken: null,
      lastActivityAt: new Date(),
    });
    const result = await acquireOrVerifyExamSessionLock(prisma, {
      attemptId: "att-1",
      studentId: "stu-other",
      authSessionId: "sess-x",
    });
    expect(result).toEqual({ allowed: false, reason: "NOT_FOUND" });
  });
});
