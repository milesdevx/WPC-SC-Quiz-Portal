import { describe, expect, it } from "vitest";
import {
  buildQuizQuestionGroups,
  dedupeQuestionIds,
  filterQuizQuestionGroups,
  type RawQuizForSelection,
  resolveQuestionVersionAssignments,
} from "@/lib/quiz-question-groups";

const SAMPLE_QUIZZES: RawQuizForSelection[] = [
  {
    id: "quiz-other",
    title: "Quiz 2 — Networking",
    status: "PUBLISHED",
    courseId: "course-net",
    course: { id: "course-net", code: "NET101", title: "Networking" },
    questions: [
      {
        id: "qq-a",
        questionId: "q-shared",
        sortOrder: 0,
        marksOverride: null,
        question: { id: "q-shared", type: "SINGLE_CHOICE", courseId: "course-net" },
        questionVersion: {
          id: "qv-shared-1",
          stem: "<p>Which layer handles IP routing?</p>",
          marks: 2,
          options: [
            { id: "o1", optionKey: "A", text: "Network layer", isCorrect: true },
            { id: "o2", optionKey: "B", text: "Physical layer", isCorrect: false },
          ],
        },
      },
      {
        id: "qq-b",
        questionId: "q-net-2",
        sortOrder: 1,
        marksOverride: 5,
        question: { id: "q-net-2", type: "ESSAY", courseId: "course-net" },
        questionVersion: {
          id: "qv-net-2",
          stem: "Explain TCP three-way handshake.",
          marks: 3,
          options: [],
        },
      },
    ],
  },
  {
    id: "quiz-current",
    title: "Quiz 1 — Computer Basics",
    status: "DRAFT",
    courseId: "course-cs",
    course: { id: "course-cs", code: "CS101", title: "Computer Basics" },
    questions: [
      {
        id: "qq-c",
        questionId: "q-shared",
        sortOrder: 0,
        marksOverride: null,
        question: { id: "q-shared", type: "SINGLE_CHOICE", courseId: "course-net" },
        questionVersion: {
          id: "qv-shared-1",
          stem: "<p>Which layer handles IP routing?</p>",
          marks: 2,
          options: [
            { id: "o1", optionKey: "A", text: "Network layer", isCorrect: true },
            { id: "o2", optionKey: "B", text: "Physical layer", isCorrect: false },
          ],
        },
      },
      {
        id: "qq-d",
        questionId: "q-cs-1",
        sortOrder: 1,
        marksOverride: null,
        question: { id: "q-cs-1", type: "TRUE_FALSE", courseId: "course-cs" },
        questionVersion: {
          id: "qv-cs-1",
          stem: "RAM is volatile memory.",
          marks: 1,
          options: [
            { id: "o3", optionKey: "T", text: "True", isCorrect: true },
            { id: "o4", optionKey: "F", text: "False", isCorrect: false },
          ],
        },
      },
    ],
  },
];

describe("Manage Quiz — Select Existing Questions by Quiz", () => {
  it("groups quizzes with current quiz first and computes totals using marksOverride", () => {
    const groups = buildQuizQuestionGroups({
      currentQuizId: "quiz-current",
      initialQuestionIds: ["q-shared", "q-cs-1"],
      quizzes: SAMPLE_QUIZZES,
    });

    expect(groups.map((g) => g.id)).toEqual(["quiz-current", "quiz-other"]);

    const current = groups[0];
    expect(current?.isCurrentQuiz).toBe(true);
    expect(current?.questionCount).toBe(2);
    expect(current?.totalMarks).toBe(3);
    expect(current?.questions[0]?.plainStem).toBe("Which layer handles IP routing?");
    expect(current?.questions[0]?.alreadyInCurrentQuiz).toBe(true);

    const other = groups[1];
    expect(other?.questionCount).toBe(2);
    // Uses marksOverride (5) instead of version default (3) -> 2 + 5 = 7
    expect(other?.totalMarks).toBe(7);
    expect(other?.questions[1]?.alreadyInCurrentQuiz).toBe(false);
  });

  it("filters by search text, quiz, course, question type, and selection status", () => {
    const groups = buildQuizQuestionGroups({
      currentQuizId: "quiz-current",
      initialQuestionIds: ["q-shared", "q-cs-1"],
      quizzes: SAMPLE_QUIZZES,
    });
    const selected = new Set(["q-shared", "q-cs-1"]);

    // Search
    const bySearch = filterQuizQuestionGroups(groups, selected, {
      search: "handshake",
      quizId: "all",
      type: "all",
      courseId: "all",
      selection: "all",
    });
    expect(bySearch).toHaveLength(1);
    expect(bySearch[0]?.questions.map((q) => q.questionId)).toEqual(["q-net-2"]);

    // Filter by quiz
    const byQuiz = filterQuizQuestionGroups(groups, selected, {
      search: "",
      quizId: "quiz-current",
      type: "all",
      courseId: "all",
      selection: "all",
    });
    expect(byQuiz).toHaveLength(1);
    expect(byQuiz[0]?.id).toBe("quiz-current");

    // Filter by course
    const byCourse = filterQuizQuestionGroups(groups, selected, {
      search: "",
      quizId: "all",
      type: "all",
      courseId: "course-net",
      selection: "all",
    });
    expect(byCourse.flatMap((g) => g.questions.map((q) => q.questionId))).toEqual([
      "q-shared",
      "q-net-2",
    ]);

    // Filter by type
    const byType = filterQuizQuestionGroups(groups, selected, {
      search: "",
      quizId: "all",
      type: "TRUE_FALSE",
      courseId: "all",
      selection: "all",
    });
    expect(byType.flatMap((g) => g.questions.map((q) => q.questionId))).toEqual(["q-cs-1"]);

    // Filter by unselected
    const unselected = filterQuizQuestionGroups(groups, selected, {
      search: "",
      quizId: "all",
      type: "all",
      courseId: "all",
      selection: "unselected",
    });
    expect(unselected.flatMap((g) => g.questions.map((q) => q.questionId))).toEqual(["q-net-2"]);

    // Filter by selected
    const onlySelected = filterQuizQuestionGroups(groups, selected, {
      search: "",
      quizId: "quiz-other",
      type: "all",
      courseId: "all",
      selection: "selected",
    });
    expect(onlySelected.flatMap((g) => g.questions.map((q) => q.questionId))).toEqual(["q-shared"]);
  });

  it("prevents duplicates and preserves existing version & marksOverride while ignoring unauthorized IDs", () => {
    expect(dedupeQuestionIds(["q-1", "q-2", "q-1", "q-3", "q-2"])).toEqual(["q-1", "q-2", "q-3"]);

    const assignments = resolveQuestionVersionAssignments({
      requestedQuestionIds: ["q-existing", "q-new-auth", "q-existing", "q-unauthorized"],
      existingQuizQuestions: [
        { questionId: "q-existing", questionVersionId: "qv-old-pinned", marksOverride: 4.5 },
      ],
      authorizedQuestions: [
        { id: "q-existing", latestVersionId: "qv-newer" },
        { id: "q-new-auth", latestVersionId: "qv-new-1" },
      ],
    });

    expect(assignments).toEqual([
      {
        questionId: "q-existing",
        questionVersionId: "qv-old-pinned",
        sortOrder: 0,
        marksOverride: 4.5,
      },
      {
        questionId: "q-new-auth",
        questionVersionId: "qv-new-1",
        sortOrder: 1,
        marksOverride: null,
      },
    ]);
  });
});
