import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRequireApiRole } = vi.hoisted(() => ({
  mockDb: {
    attempt: {
      findUnique: vi.fn(),
    },
    attemptQuestion: {
      findMany: vi.fn(),
    },
    setting: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    session: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
  mockRequireApiRole: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
}));

import { GET as getAttemptPage } from "@/app/api/v1/attempts/[id]/pages/route";
import { computePageSliceBounds } from "@/lib/exam-page-cache";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";

describe("Background exam next-page preloading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApiRole.mockResolvedValue({
      session: { sessionId: "sess-1", user: { id: "stu-1", role: "STUDENT" } },
      error: null,
    });
    mockDb.setting.findUnique.mockResolvedValue(null);
  });

  it("computes accurate page slice bounds for 10, 25, 50, 75, and 100 question exams", () => {
    expect(computePageSliceBounds(0, 5, 10)).toEqual({
      pageIndex: 0,
      start: 0,
      end: 5,
      totalPages: 2,
    });
    expect(computePageSliceBounds(2, 10, 25)).toEqual({
      pageIndex: 2,
      start: 20,
      end: 25,
      totalPages: 3,
    });
    expect(computePageSliceBounds(0, 1, 50)).toEqual({
      pageIndex: 0,
      start: 0,
      end: 1,
      totalPages: 50,
    });
    expect(computePageSliceBounds(9, 7, 75)).toEqual({
      pageIndex: 9,
      start: 63,
      end: 70,
      totalPages: 11,
    });
    expect(computePageSliceBounds(9, 10, 100)).toEqual({
      pageIndex: 9,
      start: 90,
      end: 100,
      totalPages: 10,
    });
  });

  it("rejects unauthorized access to another student's attempt pages", async () => {
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      quizId: "quiz-1",
      studentId: "other-student",
      status: "IN_PROGRESS",
      deadlineAt: new Date(Date.now() + 600_000),
      activeSessionToken: null,
      lastActivityAt: new Date(),
      _count: { questions: 20 },
    });

    const req = new Request(`http://localhost/api/v1/attempts/${ATTEMPT_ID}/pages?page=2`);
    const res = await getAttemptPage(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(403);
    expect(mockDb.attemptQuestion.findMany).not.toHaveBeenCalled();
  });

  it("returns only the requested sanitized page slice preserving stored option order", async () => {
    mockDb.attempt.findUnique.mockResolvedValueOnce({
      id: ATTEMPT_ID,
      quizId: "quiz-1",
      studentId: "stu-1",
      status: "IN_PROGRESS",
      deadlineAt: new Date(Date.now() + 600_000),
      activeSessionToken: null,
      lastActivityAt: new Date(),
      _count: { questions: 25 },
    });
    mockDb.setting.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) =>
      where.key.startsWith("attempt_display:") ? { valueJson: { questionsPerPage: 5 } } : null,
    );
    mockDb.attemptQuestion.findMany.mockResolvedValueOnce([
      {
        questionId: "q-6",
        displayOrder: 6,
        optionOrderJson: ["C", "A", "D", "B"],
        snapshotJson: {
          questionId: "q-6",
          questionVersionId: "qv-6",
          versionNo: 1,
          type: "SINGLE_CHOICE",
          stem: "Question 6",
          marks: 2,
          explanation: "SECRET EXPLANATION",
          options: [
            { optionKey: "A", text: "Opt A", isCorrect: false },
            { optionKey: "B", text: "Opt B", isCorrect: false },
            { optionKey: "C", text: "Opt C", isCorrect: true },
            { optionKey: "D", text: "Opt D", isCorrect: false },
          ],
        },
      },
    ]);

    const req = new Request(`http://localhost/api/v1/attempts/${ATTEMPT_ID}/pages?page=2`);
    const res = await getAttemptPage(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      page: number;
      pageSize: number;
      totalQuestions: number;
      totalPages: number;
      questions: Array<{
        questionId: string;
        options: Array<{ optionKey: string; isCorrect?: boolean }>;
        explanation?: string;
      }>;
    };

    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(5);
    expect(body.totalQuestions).toBe(25);
    expect(body.totalPages).toBe(5);
    expect(mockDb.attemptQuestion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { attemptId: ATTEMPT_ID },
        skip: 5,
        take: 5,
      }),
    );

    const q = body.questions[0];
    expect(q?.questionId).toBe("q-6");
    // Exact randomized option order preserved
    expect(q?.options.map((o) => o.optionKey)).toEqual(["C", "A", "D", "B"]);
    // Zero answer leakage
    expect(q).not.toHaveProperty("explanation");
    for (const opt of q?.options ?? []) {
      expect(opt).not.toHaveProperty("isCorrect");
    }
  });
});
