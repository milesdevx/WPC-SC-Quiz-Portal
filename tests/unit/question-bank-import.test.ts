import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRequireApiRole, mockCheckCsrf, mockWriteAuditLog, mockGetInstructorCourseIds } =
  vi.hoisted(() => ({
    mockDb: {
      course: { findUnique: vi.fn() },
      quiz: { findMany: vi.fn() },
      quizQuestion: { findMany: vi.fn() },
      question: { findMany: vi.fn(), create: vi.fn() },
      questionVersion: { create: vi.fn() },
      topic: { upsert: vi.fn() },
      tag: { upsert: vi.fn() },
      questionTag: { create: vi.fn() },
      setting: { findUnique: vi.fn(), upsert: vi.fn() },
      $transaction: vi.fn(),
    },
    mockRequireApiRole: vi.fn(),
    mockCheckCsrf: vi.fn().mockReturnValue(null),
    mockWriteAuditLog: vi.fn().mockResolvedValue(undefined),
    mockGetInstructorCourseIds: vi.fn(),
  }));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));
vi.mock("@/lib/auth/audit", () => ({ writeAuditLog: mockWriteAuditLog }));
vi.mock("@/lib/question-validation", () => ({
  getInstructorCourseIds: mockGetInstructorCourseIds,
}));

import { POST as importFromQuizzesPost } from "@/app/api/v1/questions/import-from-quizzes/route";
import {
  buildActiveQuizImportGroups,
  buildAuthorizedCourseWhere,
  canActorAccessCourse,
  dedupeImportSelections,
  filterActiveQuizImportGroups,
  type RawPublishedQuizForImport,
} from "@/lib/question-bank-import";

const TARGET_COURSE_ID = "11111111-1111-4111-8111-111111111111";
const SOURCE_COURSE_ID = "22222222-2222-4222-8222-222222222222";
const SOURCE_QUIZ_ID = "33333333-3333-4333-8333-333333333333";
const Q_AVAILABLE_ID = "44444444-4444-4444-8444-444444444444";
const Q_ALREADY_IMPORTED_ID = "55555555-5555-4555-8555-555555555555";
const Q_SAME_COURSE_ID = "66666666-6666-4666-8666-666666666666";
const MEDIA_ID = "77777777-7777-4777-8777-777777777777";

const SAMPLE_QUIZZES: RawPublishedQuizForImport[] = [
  {
    id: SOURCE_QUIZ_ID,
    title: "Networking Midterm",
    status: "PUBLISHED",
    courseId: SOURCE_COURSE_ID,
    course: {
      id: SOURCE_COURSE_ID,
      code: "NET101",
      title: "Networking Basics",
      divisionId: "div-deg",
      campusId: "camp-sat",
      departmentId: "dept-it",
      department: { id: "dept-it", name: "Information Technology" },
      program: { name: "Information Technology Degree" },
    },
    creator: { fullName: "Dr. Abebe" },
    questions: [
      {
        id: "qq-1",
        questionId: Q_AVAILABLE_ID,
        sortOrder: 0,
        marksOverride: 3,
        question: {
          id: Q_AVAILABLE_ID,
          type: "SINGLE_CHOICE",
          courseId: SOURCE_COURSE_ID,
          topic: { name: "OSI Model" },
          tags: [{ tag: { name: "networking" } }],
        },
        questionVersion: {
          id: "qv-1",
          stem: "<p>Which layer handles IP addressing?</p>",
          marks: 2,
          explanation: "Layer 3 routes IP packets.",
          mediaId: MEDIA_ID,
          options: [
            { id: "opt-a", optionKey: "A", text: "Network", isCorrect: true },
            { id: "opt-b", optionKey: "B", text: "Transport", isCorrect: false },
          ],
        },
      },
      {
        id: "qq-2",
        questionId: Q_ALREADY_IMPORTED_ID,
        sortOrder: 1,
        marksOverride: null,
        question: {
          id: Q_ALREADY_IMPORTED_ID,
          type: "TRUE_FALSE",
          courseId: SOURCE_COURSE_ID,
          topic: { name: "TCP" },
          tags: [],
        },
        questionVersion: {
          id: "qv-2",
          stem: "TCP is connection-oriented.",
          marks: 1,
          explanation: null,
          mediaId: null,
          options: [
            { id: "opt-t", optionKey: "T", text: "True", isCorrect: true },
            { id: "opt-f", optionKey: "F", text: "False", isCorrect: false },
          ],
        },
      },
      {
        id: "qq-3",
        questionId: Q_SAME_COURSE_ID,
        sortOrder: 2,
        marksOverride: null,
        question: {
          id: Q_SAME_COURSE_ID,
          type: "ESSAY",
          courseId: TARGET_COURSE_ID,
          topic: null,
          tags: [],
        },
        questionVersion: {
          id: "qv-3",
          stem: "Describe DNS resolution.",
          marks: 5,
          explanation: null,
          mediaId: null,
          options: [],
        },
      },
    ],
  },
];

describe("Question Bank — Import Questions from Active Quizzes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckCsrf.mockReturnValue(null);
    mockDb.$transaction.mockImplementation(async (cb: (tx: typeof mockDb) => Promise<unknown>) =>
      cb(mockDb),
    );
  });

  it("builds quiz groups with full metadata and accurate import statuses", () => {
    const groups = buildActiveQuizImportGroups({
      quizzes: SAMPLE_QUIZZES,
      targetCourseId: TARGET_COURSE_ID,
      activeImportedSourceIds: new Set([Q_ALREADY_IMPORTED_ID]),
    });

    expect(groups).toHaveLength(1);
    const g = groups[0];
    expect(g?.programName).toBe("Information Technology Degree");
    expect(g?.departmentName).toBe("Information Technology");
    expect(g?.instructorName).toBe("Dr. Abebe");
    expect(g?.questionCount).toBe(3);
    expect(g?.availableCount).toBe(1);
    expect(g?.totalMarks).toBe(9); // 3 (override) + 1 + 5
    expect(g?.questions.map((q) => q.importStatus)).toEqual([
      "available",
      "already_imported",
      "already_in_bank",
    ]);
  });

  it("filters by quiz title, question text, course, department, type, and import status", () => {
    const groups = buildActiveQuizImportGroups({
      quizzes: SAMPLE_QUIZZES,
      targetCourseId: TARGET_COURSE_ID,
      activeImportedSourceIds: new Set([Q_ALREADY_IMPORTED_ID]),
    });

    expect(
      filterActiveQuizImportGroups(groups, {
        quizSearch: "midterm",
        questionSearch: "IP addressing",
        courseId: SOURCE_COURSE_ID,
        departmentId: "dept-it",
        type: "SINGLE_CHOICE",
        importStatus: "available",
      }).flatMap((g) => g.questions.map((q) => q.questionId)),
    ).toEqual([Q_AVAILABLE_ID]);

    expect(
      filterActiveQuizImportGroups(groups, {
        quizSearch: "",
        questionSearch: "",
        courseId: "all",
        departmentId: "all",
        type: "all",
        importStatus: "imported",
      }).flatMap((g) => g.questions.map((q) => q.questionId)),
    ).toEqual([Q_ALREADY_IMPORTED_ID, Q_SAME_COURSE_ID]);

    expect(
      filterActiveQuizImportGroups(groups, {
        quizSearch: "nonexistent",
        questionSearch: "",
        courseId: "all",
        departmentId: "all",
        type: "all",
        importStatus: "all",
      }),
    ).toEqual([]);
  });

  it("enforces fail-closed academic scope checks per role", () => {
    expect(buildAuthorizedCourseWhere({ role: "SUPERADMIN", departmentId: null }, [])).toEqual({
      archivedAt: null,
    });

    expect(buildAuthorizedCourseWhere({ role: "INSTRUCTOR", departmentId: null }, [])).toEqual({
      id: "00000000-0000-0000-0000-000000000000",
    });

    expect(
      canActorAccessCourse(
        { role: "INSTRUCTOR", departmentId: null },
        { id: TARGET_COURSE_ID, campusId: "c1", divisionId: "d1", departmentId: "dep1" },
        [TARGET_COURSE_ID],
      ),
    ).toBe(true);

    expect(
      canActorAccessCourse(
        { role: "INSTRUCTOR", departmentId: null },
        { id: SOURCE_COURSE_ID, campusId: "c1", divisionId: "d1", departmentId: "dep1" },
        [TARGET_COURSE_ID],
      ),
    ).toBe(false);

    expect(
      canActorAccessCourse(
        { role: "DEPT_HEAD", departmentId: "dep-other" },
        { id: SOURCE_COURSE_ID, campusId: "c1", divisionId: "d1", departmentId: "dep-it" },
        [],
      ),
    ).toBe(false);
  });

  it("imports independent copies preserving full structure, skips duplicates, and leaves source quiz untouched", async () => {
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: "inst-1", role: "INSTRUCTOR", departmentId: null } },
      error: null,
    });
    mockGetInstructorCourseIds.mockResolvedValue([TARGET_COURSE_ID, SOURCE_COURSE_ID]);
    mockDb.course.findUnique.mockResolvedValue({
      id: TARGET_COURSE_ID,
      campusId: "camp-sat",
      divisionId: "div-deg",
      departmentId: "dept-it",
      archivedAt: null,
    });
    mockDb.setting.findUnique.mockResolvedValue({
      valueJson: { [Q_ALREADY_IMPORTED_ID]: "existing-copy-id" },
    });
    mockDb.question.findMany.mockResolvedValue([{ id: "existing-copy-id" }]);
    mockDb.quizQuestion.findMany.mockResolvedValue([
      {
        quizId: SOURCE_QUIZ_ID,
        questionId: Q_AVAILABLE_ID,
        marksOverride: 3,
        question: {
          id: Q_AVAILABLE_ID,
          courseId: SOURCE_COURSE_ID,
          type: "SINGLE_CHOICE",
          difficulty: "MEDIUM",
          topic: { name: "OSI Model" },
          tags: [{ tag: { name: "networking" } }],
        },
        questionVersion: {
          stem: "<p>Which layer handles IP addressing?</p>",
          stemFormat: "RICH_HTML",
          explanation: "Layer 3 routes IP packets.",
          marks: 2,
          negativeMarks: 0.5,
          answerKeyJson: { key: "A" },
          mediaId: MEDIA_ID,
          options: [
            {
              optionKey: "A",
              text: "Network",
              isCorrect: true,
              weight: 100,
              matchTarget: null,
              sortOrder: 0,
            },
            {
              optionKey: "B",
              text: "Transport",
              isCorrect: false,
              weight: 0,
              matchTarget: null,
              sortOrder: 1,
            },
          ],
        },
      },
      {
        quizId: SOURCE_QUIZ_ID,
        questionId: Q_ALREADY_IMPORTED_ID,
        marksOverride: null,
        question: {
          id: Q_ALREADY_IMPORTED_ID,
          courseId: SOURCE_COURSE_ID,
          type: "TRUE_FALSE",
          difficulty: "EASY",
          topic: null,
          tags: [],
        },
        questionVersion: {
          stem: "TCP is connection-oriented.",
          stemFormat: "RICH_HTML",
          explanation: null,
          marks: 1,
          negativeMarks: 0,
          answerKeyJson: null,
          mediaId: null,
          options: [],
        },
      },
      {
        quizId: SOURCE_QUIZ_ID,
        questionId: Q_SAME_COURSE_ID,
        marksOverride: null,
        question: {
          id: Q_SAME_COURSE_ID,
          courseId: TARGET_COURSE_ID,
          type: "ESSAY",
          difficulty: "HARD",
          topic: null,
          tags: [],
        },
        questionVersion: {
          stem: "Describe DNS resolution.",
          stemFormat: "RICH_HTML",
          explanation: null,
          marks: 5,
          negativeMarks: 0,
          answerKeyJson: null,
          mediaId: null,
          options: [],
        },
      },
    ]);
    mockDb.topic.upsert.mockResolvedValue({ id: "new-topic-id" });
    mockDb.question.create.mockResolvedValue({ id: "new-question-copy-id" });
    mockDb.questionVersion.create.mockResolvedValue({ id: "new-qv-id" });
    mockDb.tag.upsert.mockResolvedValue({ id: "tag-net-id" });
    mockDb.questionTag.create.mockResolvedValue({});
    mockDb.setting.upsert.mockResolvedValue({});

    expect(
      dedupeImportSelections([
        { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_AVAILABLE_ID },
        { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_AVAILABLE_ID },
      ]),
    ).toHaveLength(1);

    const req = new Request("http://localhost/api/v1/questions/import-from-quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetCourseId: TARGET_COURSE_ID,
        items: [
          { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_AVAILABLE_ID },
          { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_AVAILABLE_ID },
          { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_ALREADY_IMPORTED_ID },
          { sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_SAME_COURSE_ID },
        ],
      }),
    });
    const res = await importFromQuizzesPost(req);
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      importedCount: number;
      skippedCount: number;
      skipped: Array<{ reason: string }>;
    };
    expect(body.importedCount).toBe(1);
    expect(body.skippedCount).toBe(2);
    expect(body.skipped.map((s) => s.reason)).toEqual(["already_imported", "already_in_bank"]);

    expect(mockDb.questionVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          questionId: "new-question-copy-id",
          stem: "<p>Which layer handles IP addressing?</p>",
          explanation: "Layer 3 routes IP packets.",
          marks: 3, // preserved marksOverride
          negativeMarks: 0.5,
          mediaId: MEDIA_ID,
          answerKeyJson: { key: "A" },
        }),
      }),
    );
    expect(mockDb.setting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: `qb_imported_map:${TARGET_COURSE_ID}` },
        update: expect.objectContaining({
          valueJson: {
            [Q_ALREADY_IMPORTED_ID]: "existing-copy-id",
            [Q_AVAILABLE_ID]: "new-question-copy-id",
          },
        }),
      }),
    );
  });

  it("blocks unauthorized target course imports with 403", async () => {
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: "inst-1", role: "INSTRUCTOR", departmentId: null } },
      error: null,
    });
    mockGetInstructorCourseIds.mockResolvedValue([SOURCE_COURSE_ID]);
    mockDb.course.findUnique.mockResolvedValue({
      id: TARGET_COURSE_ID,
      campusId: "camp-sat",
      divisionId: "div-deg",
      departmentId: "dept-it",
      archivedAt: null,
    });

    const req = new Request("http://localhost/api/v1/questions/import-from-quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetCourseId: TARGET_COURSE_ID,
        items: [{ sourceQuizId: SOURCE_QUIZ_ID, sourceQuestionId: Q_AVAILABLE_ID }],
      }),
    });
    const res = await importFromQuizzesPost(req);
    expect(res.status).toBe(403);
    expect(mockDb.question.create).not.toHaveBeenCalled();
  });
});
