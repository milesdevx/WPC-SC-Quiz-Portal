export interface SelectableQuestionOption {
  id: string;
  optionKey: string;
  text: string;
  isCorrect: boolean;
}

export interface SelectableQuestionItem {
  questionId: string;
  questionVersionId: string;
  questionNumber: number;
  stem: string;
  plainStem: string;
  type: string;
  marks: number;
  options: SelectableQuestionOption[];
  quizId: string;
  quizTitle: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  alreadyInCurrentQuiz: boolean;
}

export interface SelectableQuizGroup {
  id: string;
  title: string;
  status: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  isCurrentQuiz: boolean;
  isUnassignedGroup?: boolean;
  questionCount: number;
  totalMarks: number;
  questions: SelectableQuestionItem[];
}

export type SelectionFilterValue = "all" | "selected" | "unselected";

export interface QuestionSelectionFilters {
  search: string;
  quizId: string;
  type: string;
  courseId: string;
  selection: SelectionFilterValue;
}

export interface RawQuizForSelection {
  id: string;
  title: string;
  status: string;
  courseId: string;
  course: {
    id: string;
    code: string;
    title: string;
  };
  questions: Array<{
    id: string;
    questionId: string;
    sortOrder: number;
    marksOverride: number | string | { toNumber(): number } | null;
    question: {
      id: string;
      type: string;
      courseId: string;
    };
    questionVersion: {
      id: string;
      stem: string;
      marks: number | string | { toNumber(): number };
      options: Array<{
        id: string;
        optionKey: string;
        text: string;
        isCorrect: boolean;
      }>;
    };
  }>;
}

export interface RawUnassignedQuestionForSelection {
  id: string;
  type: string;
  courseId: string;
  course: {
    id: string;
    code: string;
    title: string;
  };
  versions: Array<{
    id: string;
    stem: string;
    marks: number | string | { toNumber(): number };
    options: Array<{
      id: string;
      optionKey: string;
      text: string;
      isCorrect: boolean;
    }>;
  }>;
}

export const UNASSIGNED_QUIZ_GROUP_ID = "__unassigned__";

export function toNumericMarks(
  value: number | string | { toNumber(): number } | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof value === "object" && typeof value.toNumber === "function") {
    const n = value.toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function stripHtmlPlainText(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function dedupeQuestionIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  return unique;
}

export function buildQuizQuestionGroups(input: {
  currentQuizId: string;
  initialQuestionIds: readonly string[];
  quizzes: readonly RawQuizForSelection[];
  unassignedQuestions?: readonly RawUnassignedQuestionForSelection[];
}): SelectableQuizGroup[] {
  const initialSet = new Set(input.initialQuestionIds);
  const groups: SelectableQuizGroup[] = [];

  // Put the quiz currently being edited first, then other quizzes in their original order.
  const sortedQuizzes = [...input.quizzes].sort((a, b) => {
    if (a.id === input.currentQuizId) return -1;
    if (b.id === input.currentQuizId) return 1;
    return 0;
  });

  for (const quiz of sortedQuizzes) {
    const items: SelectableQuestionItem[] = quiz.questions.map((qq, idx) => {
      const marks = toNumericMarks(
        qq.marksOverride !== null ? qq.marksOverride : qq.questionVersion.marks,
      );
      return {
        questionId: qq.questionId,
        questionVersionId: qq.questionVersion.id,
        questionNumber: idx + 1,
        stem: qq.questionVersion.stem,
        plainStem: stripHtmlPlainText(qq.questionVersion.stem),
        type: qq.question.type,
        marks,
        options: qq.questionVersion.options.map((opt) => ({
          id: opt.id,
          optionKey: opt.optionKey,
          text: stripHtmlPlainText(opt.text),
          isCorrect: opt.isCorrect,
        })),
        quizId: quiz.id,
        quizTitle: quiz.title,
        courseId: quiz.course.id,
        courseCode: quiz.course.code,
        courseTitle: quiz.course.title,
        alreadyInCurrentQuiz: initialSet.has(qq.questionId),
      };
    });

    const totalMarks = Number(items.reduce((sum, q) => sum + q.marks, 0).toFixed(2));
    groups.push({
      id: quiz.id,
      title: quiz.title,
      status: quiz.status,
      courseId: quiz.course.id,
      courseCode: quiz.course.code,
      courseTitle: quiz.course.title,
      isCurrentQuiz: quiz.id === input.currentQuizId,
      questionCount: items.length,
      totalMarks,
      questions: items,
    });
  }

  const unassigned = input.unassignedQuestions ?? [];
  if (unassigned.length > 0) {
    const items: SelectableQuestionItem[] = [];
    for (const q of unassigned) {
      const version = q.versions[0];
      if (!version) continue;
      items.push({
        questionId: q.id,
        questionVersionId: version.id,
        questionNumber: items.length + 1,
        stem: version.stem,
        plainStem: stripHtmlPlainText(version.stem),
        type: q.type,
        marks: toNumericMarks(version.marks),
        options: version.options.map((opt) => ({
          id: opt.id,
          optionKey: opt.optionKey,
          text: stripHtmlPlainText(opt.text),
          isCorrect: opt.isCorrect,
        })),
        quizId: UNASSIGNED_QUIZ_GROUP_ID,
        quizTitle: "Unassigned Question Bank",
        courseId: q.course.id,
        courseCode: q.course.code,
        courseTitle: q.course.title,
        alreadyInCurrentQuiz: initialSet.has(q.id),
      });
    }

    if (items.length > 0) {
      const totalMarks = Number(items.reduce((sum, q) => sum + q.marks, 0).toFixed(2));
      groups.push({
        id: UNASSIGNED_QUIZ_GROUP_ID,
        title: "Unassigned Question Bank",
        status: "BANK",
        courseId: "all",
        courseCode: "BANK",
        courseTitle: "Questions not yet added to any quiz",
        isCurrentQuiz: false,
        isUnassignedGroup: true,
        questionCount: items.length,
        totalMarks,
        questions: items,
      });
    }
  }

  return groups;
}

export function filterQuizQuestionGroups(
  groups: readonly SelectableQuizGroup[],
  selectedQuestionIds: ReadonlySet<string>,
  filters: QuestionSelectionFilters,
): SelectableQuizGroup[] {
  const query = filters.search.trim().toLowerCase();
  const filtered: SelectableQuizGroup[] = [];

  for (const group of groups) {
    if (filters.quizId !== "all" && group.id !== filters.quizId) {
      continue;
    }

    const matchingQuestions = group.questions.filter((q) => {
      if (filters.courseId !== "all" && q.courseId !== filters.courseId) {
        return false;
      }
      if (filters.type !== "all" && q.type !== filters.type) {
        return false;
      }
      const isSelected = selectedQuestionIds.has(q.questionId);
      if (filters.selection === "selected" && !isSelected) return false;
      if (filters.selection === "unselected" && isSelected) return false;

      if (query) {
        const haystack = [
          q.plainStem,
          q.quizTitle,
          q.courseCode,
          q.courseTitle,
          q.type.replaceAll("_", " "),
          ...q.options.map((o) => o.text),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    if (matchingQuestions.length > 0) {
      filtered.push({
        ...group,
        questions: matchingQuestions,
      });
    } else if (
      query === "" &&
      filters.type === "all" &&
      filters.courseId === "all" &&
      filters.selection === "all" &&
      (filters.quizId === "all" || filters.quizId === group.id)
    ) {
      // Keep empty quiz groups visible when no narrowing filter is active
      filtered.push(group);
    }
  }

  return filtered;
}

export function resolveQuestionVersionAssignments<TMarks = number | string | null>(input: {
  requestedQuestionIds: readonly string[];
  existingQuizQuestions: ReadonlyArray<{
    questionId: string;
    questionVersionId: string;
    marksOverride: TMarks | null;
  }>;
  authorizedQuestions: ReadonlyArray<{
    id: string;
    latestVersionId: string | null;
  }>;
}): Array<{
  questionId: string;
  questionVersionId: string;
  sortOrder: number;
  marksOverride: TMarks | null;
}> {
  const uniqueIds = dedupeQuestionIds(input.requestedQuestionIds);
  const existingMap = new Map(input.existingQuizQuestions.map((row) => [row.questionId, row]));
  const authorizedMap = new Map(input.authorizedQuestions.map((q) => [q.id, q.latestVersionId]));

  const rows: Array<{
    questionId: string;
    questionVersionId: string;
    sortOrder: number;
    marksOverride: TMarks | null;
  }> = [];

  for (const questionId of uniqueIds) {
    const existing = existingMap.get(questionId);
    if (existing) {
      rows.push({
        questionId,
        questionVersionId: existing.questionVersionId,
        sortOrder: rows.length,
        marksOverride: existing.marksOverride,
      });
      continue;
    }

    const latestVersionId = authorizedMap.get(questionId);
    if (!latestVersionId) continue;

    rows.push({
      questionId,
      questionVersionId: latestVersionId,
      sortOrder: rows.length,
      marksOverride: null,
    });
  }

  return rows;
}
