import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRequireApiRole, mockCheckCsrf } = vi.hoisted(() => ({
  mockDb: {
    attempt: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    attemptEvent: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  mockRequireApiRole: vi.fn(),
  mockCheckCsrf: vi.fn().mockReturnValue(null),
}));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));

import { POST as submitPost } from "@/app/api/v1/attempts/[id]/submit/route";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_ID = "stu-1";

function makeRequest(body?: Record<string, unknown>) {
  return new Request(`http://localhost/api/v1/attempts/${ATTEMPT_ID}/submit`, {
    method: "POST",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
}

describe("Exam submission confirmation & early auto-submit guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckCsrf.mockReturnValue(null);
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: STUDENT_ID, role: "STUDENT" } },
      error: null,
    });
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockDb) => unknown) =>
      fn(mockDb),
    );
    mockDb.attemptEvent.create.mockResolvedValue({});
  });

  it("rejects manual submit without explicit confirmation before deadline", async () => {
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      studentId: STUDENT_ID,
      status: "IN_PROGRESS",
      deadlineAt: new Date(Date.now() + 600_000),
      submittedAt: null,
    });

    const res = await submitPost(makeRequest(), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("CONFIRMATION_REQUIRED");
    expect(mockDb.attempt.updateMany).not.toHaveBeenCalled();
  });

  it("rejects auto_expire BEFORE server deadline and returns real remainingMs", async () => {
    const deadlineAt = new Date(Date.now() + 300_000);
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      studentId: STUDENT_ID,
      status: "IN_PROGRESS",
      deadlineAt,
      submittedAt: null,
    });

    const res = await submitPost(makeRequest({ mode: "auto_expire" }), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      error: { code: string };
      remainingMs: number;
      deadlineAt: string;
    };
    expect(body.error.code).toBe("DEADLINE_NOT_REACHED");
    expect(body.remainingMs).toBeGreaterThan(200_000);
    expect(body.deadlineAt).toBe(deadlineAt.toISOString());
    expect(mockDb.attempt.updateMany).not.toHaveBeenCalled();
  });

  it("submits once when student explicitly confirms manual submission", async () => {
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      studentId: STUDENT_ID,
      status: "IN_PROGRESS",
      deadlineAt: new Date(Date.now() + 600_000),
      submittedAt: null,
    });
    mockDb.attempt.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await submitPost(makeRequest({ mode: "manual", confirmed: true }), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      alreadySubmitted: boolean;
      status: string;
    };
    expect(body.ok).toBe(true);
    expect(body.alreadySubmitted).toBe(false);
    expect(body.status).toBe("SUBMITTED");
    expect(mockDb.attemptEvent.create).toHaveBeenCalledTimes(1);
  });

  it("auto-submits ONLY after server deadline has passed with atomic deadline guard", async () => {
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      studentId: STUDENT_ID,
      status: "IN_PROGRESS",
      deadlineAt: new Date(Date.now() - 5_000),
      submittedAt: null,
    });
    mockDb.attempt.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await submitPost(makeRequest({ mode: "auto_expire" }), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; alreadySubmitted: boolean };
    expect(body.status).toBe("AUTO_SUBMITTED");
    expect(body.alreadySubmitted).toBe(false);
    expect(mockDb.attempt.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: ATTEMPT_ID,
          status: "IN_PROGRESS",
          deadlineAt: expect.objectContaining({ lte: expect.any(Date) }),
        }),
      }),
    );
  });

  it("returns 409 DEADLINE_NOT_REACHED if instructor extends deadline mid-request", async () => {
    const extendedDeadline = new Date(Date.now() + 300_000);
    mockDb.attempt.findUnique
      .mockResolvedValueOnce({
        id: ATTEMPT_ID,
        studentId: STUDENT_ID,
        status: "IN_PROGRESS",
        deadlineAt: new Date(Date.now() - 1_000),
        submittedAt: null,
      })
      .mockResolvedValueOnce({
        status: "IN_PROGRESS",
        submittedAt: null,
      })
      .mockResolvedValueOnce({
        deadlineAt: extendedDeadline,
      });
    mockDb.attempt.updateMany.mockResolvedValueOnce({ count: 0 });

    const res = await submitPost(makeRequest({ mode: "auto_expire" }), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string }; remainingMs: number };
    expect(body.error.code).toBe("DEADLINE_NOT_REACHED");
    expect(body.remainingMs).toBeGreaterThan(200_000);
  });

  it("handles duplicate submission requests idempotently without duplicate events", async () => {
    const originalSubmittedAt = new Date("2027-01-01T12:00:00.000Z");
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      studentId: STUDENT_ID,
      status: "SUBMITTED",
      deadlineAt: new Date(Date.now() + 600_000),
      submittedAt: originalSubmittedAt,
    });

    const res = await submitPost(makeRequest({ mode: "manual", confirmed: true }), {
      params: Promise.resolve({ id: ATTEMPT_ID }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      alreadySubmitted: boolean;
      status: string;
      submittedAt: string;
    };
    expect(body.ok).toBe(true);
    expect(body.alreadySubmitted).toBe(true);
    expect(body.status).toBe("SUBMITTED");
    expect(body.submittedAt).toBe(originalSubmittedAt.toISOString());
    expect(mockDb.attempt.updateMany).not.toHaveBeenCalled();
    expect(mockDb.attemptEvent.create).not.toHaveBeenCalled();
  });
});
