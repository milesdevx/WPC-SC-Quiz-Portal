import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockDb,
  mockWriteAuditLog,
  mockRequireApiRole,
  mockCheckCsrf,
  mockOwnsCourse,
  mockGetInstructorCourseIds,
  mockHashPassword,
} = vi.hoisted(() => ({
  mockDb: {
    quiz: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    quizQuestion: {
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    question: {
      findMany: vi.fn(),
    },
    setting: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  mockWriteAuditLog: vi.fn().mockResolvedValue(undefined),
  mockRequireApiRole: vi.fn(),
  mockCheckCsrf: vi.fn().mockReturnValue(null),
  mockOwnsCourse: vi.fn(),
  mockGetInstructorCourseIds: vi.fn(),
  mockHashPassword: vi.fn().mockResolvedValue("argon2-hash"),
}));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/audit", () => ({ writeAuditLog: mockWriteAuditLog }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));
vi.mock("@/lib/question-validation", () => ({
  instructorOwnsCourse: mockOwnsCourse,
  getInstructorCourseIds: mockGetInstructorCourseIds,
}));
vi.mock("@/lib/auth/password", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/password")>("@/lib/auth/password");
  return { ...actual, hashPassword: mockHashPassword };
});

import { PATCH as updateQuizPatch } from "@/app/api/v1/quizzes/[id]/route";
import { clampQuestionsPerPage } from "@/lib/quiz-review";

const QUIZ_ID = "11111111-1111-4111-8111-111111111111";
const COURSE_ID = "22222222-2222-4222-8222-222222222222";
const QUESTION_ID = "33333333-3333-4333-8333-333333333333";

describe("Edit Quiz — Instructor operational settings & Questions per page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: "inst-1", role: "INSTRUCTOR" } },
      error: null,
    });
    mockCheckCsrf.mockReturnValue(null);
    mockOwnsCourse.mockResolvedValue(true);
    mockGetInstructorCourseIds.mockResolvedValue([COURSE_ID]);
    mockDb.quizQuestion.findMany.mockResolvedValue([]);
    mockDb.$transaction.mockImplementation(async (cb: (tx: typeof mockDb) => Promise<unknown>) =>
      cb(mockDb),
    );
    mockDb.setting.findUnique.mockResolvedValue(null);
    mockDb.setting.upsert.mockResolvedValue({});
  });

  it("clamps questionsPerPage strictly between 1 and 10 with default 1", () => {
    expect(clampQuestionsPerPage(undefined)).toBe(1);
    expect(clampQuestionsPerPage("not-a-number")).toBe(1);
    expect(clampQuestionsPerPage(0)).toBe(1);
    expect(clampQuestionsPerPage(-3)).toBe(1);
    expect(clampQuestionsPerPage(1)).toBe(1);
    expect(clampQuestionsPerPage(5)).toBe(5);
    expect(clampQuestionsPerPage(7.9)).toBe(7);
    expect(clampQuestionsPerPage(10)).toBe(10);
    expect(clampQuestionsPerPage(25)).toBe(10);
  });

  it("allows assigned instructor to edit operational settings on PUBLISHED quiz without changing status", async () => {
    const openAt = new Date("2027-02-01T08:00:00.000Z");
    const closeAt = new Date("2027-02-01T10:00:00.000Z");
    const nextCloseAt = new Date("2027-02-01T11:00:00.000Z");

    mockDb.quiz.findUnique.mockResolvedValue({
      id: QUIZ_ID,
      courseId: COURSE_ID,
      status: "PUBLISHED",
      durationMinutes: 45,
      maxAttempts: 1,
      openAt,
      closeAt,
      accessCodeHash: null,
    });
    mockDb.quiz.update.mockResolvedValue({
      id: QUIZ_ID,
      title: "Mid Exam",
      status: "PUBLISHED",
      durationMinutes: 60,
      maxAttempts: 2,
      openAt,
      closeAt: nextCloseAt,
      accessCodeHash: "argon2-hash",
    });

    const req = new Request(`http://10.197.3.32/api/v1/quizzes/${QUIZ_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        durationMinutes: 60,
        maxAttempts: 2,
        questionsPerPage: 5,
        closeAt: nextCloseAt.toISOString(),
        accessCode: "secret123",
        lockSingleSession: true,
      }),
    });
    const res = await updateQuizPatch(req, { params: Promise.resolve({ id: QUIZ_ID }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.item.status).toBe("PUBLISHED");
    expect(data.item.questionsPerPage).toBe(5);
    expect(data.item.hasAccessCode).toBe(true);
    expect(data.item.lockSingleSession).toBe(true);
    expect(mockHashPassword).toHaveBeenCalledWith("secret123");

    // Audit log records diff without exposing plaintext password or hash
    const auditCall = mockWriteAuditLog.mock.calls[0]?.[0];
    expect(auditCall.action).toBe("QUIZ_UPDATED");
    expect(auditCall.metaJson.statusPreserved).toBe("PUBLISHED");
    expect(auditCall.metaJson.changes.durationMinutes).toEqual({ previous: 45, next: 60 });
    expect(auditCall.metaJson.changes.questionsPerPage).toEqual({ previous: 1, next: 5 });
    expect(auditCall.metaJson.changes.password).toEqual({ previous: "none", next: "set" });
    expect(JSON.stringify(auditCall.metaJson)).not.toContain("secret123");
    expect(JSON.stringify(auditCall.metaJson)).not.toContain("argon2-hash");
  });

  it("blocks unauthorized instructors from editing another instructor's quiz", async () => {
    mockOwnsCourse.mockResolvedValue(false);
    mockGetInstructorCourseIds.mockResolvedValue(["99999999-9999-4999-8999-999999999999"]);
    mockDb.quiz.findUnique.mockResolvedValue({
      id: QUIZ_ID,
      courseId: COURSE_ID,
      status: "PUBLISHED",
      durationMinutes: 45,
      maxAttempts: 1,
      openAt: new Date("2027-02-01T08:00:00.000Z"),
      closeAt: new Date("2027-02-01T10:00:00.000Z"),
      accessCodeHash: null,
    });

    const req = new Request(`http://10.197.3.32/api/v1/quizzes/${QUIZ_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionsPerPage: 3 }),
    });
    const res = await updateQuizPatch(req, { params: Promise.resolve({ id: QUIZ_ID }) });
    expect(res.status).toBe(403);
    expect(mockDb.quiz.update).not.toHaveBeenCalled();
  });

  it("rejects inverted opening/closing schedule and locked question changes", async () => {
    const openAt = new Date("2027-02-01T10:00:00.000Z");
    const closeAt = new Date("2027-02-01T12:00:00.000Z");
    mockDb.quiz.findUnique.mockResolvedValue({
      id: QUIZ_ID,
      courseId: COURSE_ID,
      status: "PUBLISHED",
      durationMinutes: 45,
      maxAttempts: 1,
      openAt,
      closeAt,
      accessCodeHash: null,
    });

    const badScheduleReq = new Request(`http://10.197.3.32/api/v1/quizzes/${QUIZ_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closeAt: "2027-02-01T09:00:00.000Z" }),
    });
    expect(
      (await updateQuizPatch(badScheduleReq, { params: Promise.resolve({ id: QUIZ_ID }) })).status,
    ).toBe(400);

    const lockedQuestionsReq = new Request(`http://10.197.3.32/api/v1/quizzes/${QUIZ_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionIds: [QUESTION_ID] }),
    });
    expect(
      (await updateQuizPatch(lockedQuestionsReq, { params: Promise.resolve({ id: QUIZ_ID }) }))
        .status,
    ).toBe(409);
  });
});
