import type { Prisma } from "@/generated/prisma/client";
import {
  canAccessAcademicScope,
  getAllowedCampusIds,
  getAllowedDivisionIds,
  getDeptHeadDepartmentIds,
  hasGlobalDivisionAccess,
  type ScopedActor,
} from "@/lib/auth/permissions";
import { stripHtmlPlainText, toNumericMarks } from "@/lib/quiz-question-groups";

export type QuestionImportStatus = "available" | "already_in_bank" | "already_imported";

export interface ActiveQuizImportOption {
  id: string;
  optionKey: string;
  text: string;
  isCorrect: boolean;
}

export interface ActiveQuizImportQuestion {
  quizQuestionId: string;
  questionId: string;
  questionVersionId: string;
  questionNumber: number;
  stem: string;
  plainStem: string;
  type: string;
  marks: number;
  topicName: string | null;
  tags: string[];
  hasExplanation: boolean;
  hasMedia: boolean;
  options: ActiveQuizImportOption[];
  sourceQuizId: string;
  sourceQuizTitle: string;
  sourceCourseId: string;
  importStatus: QuestionImportStatus;
}

export interface ActiveQuizImportGroup {
  id: string;
  title: string;
  status: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  programName: string | null;
  departmentId: string;
  departmentName: string;
  instructorName: string;
  questionCount: number;
  availableCount: number;
  totalMarks: number;
  questions: ActiveQuizImportQuestion[];
}

export type ImportStatusFilter = "all" | "available" | "imported";

export interface ActiveQuizImportFilters {
  quizSearch: string;
  questionSearch: string;
  courseId: string;
  departmentId: string;
  type: string;
  importStatus: ImportStatusFilter;
}

export interface RawPublishedQuizForImport {
  id: string;
  title: string;
  status: string;
  courseId: string;
  course: {
    id: string;
    code: string;
    title: string;
    divisionId: string | null;
    campusId: string | null;
    departmentId: string;
    department: { id: string; name: string };
    program: { name: string } | null;
  };
  creator: { fullName: string };
  questions: Array<{
    id: string;
    questionId: string;
    sortOrder: number;
    marksOverride: number | string | { toNumber(): number } | null;
    question: {
      id: string;
      type: string;
      courseId: string;
      topic: { name: string } | null;
      tags: Array<{ tag: { name: string } }>;
    };
    questionVersion: {
      id: string;
      stem: string;
      marks: number | string | { toNumber(): number };
      explanation: string | null;
      mediaId: string | null;
      options: Array<{
        id: string;
        optionKey: string;
        text: string;
        isCorrect: boolean;
      }>;
    };
  }>;
}

export function qbImportedMapKey(targetCourseId: string): string {
  return `qb_imported_map:${targetCourseId}`;
}

export function parseImportedMap(valueJson: unknown): Record<string, string> {
  if (!valueJson || typeof valueJson !== "object" || Array.isArray(valueJson)) {
    return {};
  }
  const map: Record<string, string> = {};
  for (const [k, v] of Object.entries(valueJson as Record<string, unknown>)) {
    if (typeof v === "string" && v.length > 0) {
      map[k] = v;
    }
  }
  return map;
}

/**
 * Returns a strict Prisma `CourseWhereInput` scoped to what the actor is authorized
 * to access. Returns an impossible match (fail-closed) when a scoped actor has no scope.
 */
export function buildAuthorizedCourseWhere(
  actor: ScopedActor,
  instructorCourseIds: readonly string[],
): Prisma.CourseWhereInput {
  if (actor.role === "SUPERADMIN" || hasGlobalDivisionAccess(actor)) {
    return { archivedAt: null };
  }

  if (actor.role === "INSTRUCTOR") {
    if (instructorCourseIds.length === 0) {
      return { id: "00000000-0000-0000-0000-000000000000" };
    }
    return { id: { in: [...instructorCourseIds] }, archivedAt: null };
  }

  if (actor.role === "DEPT_HEAD") {
    const deptIds = getDeptHeadDepartmentIds(actor);
    if (deptIds.length === 0) {
      return { id: "00000000-0000-0000-0000-000000000000" };
    }
    const allowedDivisions = getAllowedDivisionIds(actor);
    const allowedCampuses = getAllowedCampusIds(actor);
    return {
      archivedAt: null,
      departmentId: { in: deptIds },
      ...(allowedDivisions && allowedDivisions.length > 0
        ? { divisionId: { in: allowedDivisions } }
        : {}),
      ...(allowedCampuses && allowedCampuses.length > 0
        ? { campusId: { in: allowedCampuses } }
        : {}),
    };
  }

  if (actor.role === "ADMIN") {
    const allowedDivisions = getAllowedDivisionIds(actor);
    if (!allowedDivisions || allowedDivisions.length === 0) {
      return { id: "00000000-0000-0000-0000-000000000000" };
    }
    const allowedCampuses = getAllowedCampusIds(actor);
    return {
      archivedAt: null,
      divisionId: { in: allowedDivisions },
      ...(allowedCampuses && allowedCampuses.length > 0
        ? { campusId: { in: allowedCampuses } }
        : {}),
    };
  }

  return { id: "00000000-0000-0000-0000-000000000000" };
}

export function canActorAccessCourse(
  actor: ScopedActor,
  course: {
    id: string;
    campusId: string | null;
    divisionId: string | null;
    departmentId: string;
  },
  instructorCourseIds: readonly string[],
): boolean {
  if (actor.role === "SUPERADMIN" || hasGlobalDivisionAccess(actor)) {
    return true;
  }
  if (actor.role === "INSTRUCTOR") {
    return instructorCourseIds.includes(course.id);
  }
  return canAccessAcademicScope(actor, {
    campusId: course.campusId,
    divisionId: course.divisionId,
    departmentId: course.departmentId,
  });
}

export function determineImportStatus(input: {
  sourceQuestionId: string;
  sourceCourseId: string;
  targetCourseId: string | null;
  activeImportedSourceIds: ReadonlySet<string>;
}): QuestionImportStatus {
  if (input.targetCourseId && input.sourceCourseId === input.targetCourseId) {
    return "already_in_bank";
  }
  if (input.activeImportedSourceIds.has(input.sourceQuestionId)) {
    return "already_imported";
  }
  return "available";
}

export function buildActiveQuizImportGroups(input: {
  quizzes: readonly RawPublishedQuizForImport[];
  targetCourseId: string | null;
  activeImportedSourceIds: ReadonlySet<string>;
}): ActiveQuizImportGroup[] {
  const groups: ActiveQuizImportGroup[] = [];

  for (const quiz of input.quizzes) {
    const questions: ActiveQuizImportQuestion[] = quiz.questions.map((qq, idx) => {
      const marks = toNumericMarks(
        qq.marksOverride !== null ? qq.marksOverride : qq.questionVersion.marks,
      );
      return {
        quizQuestionId: qq.id,
        questionId: qq.questionId,
        questionVersionId: qq.questionVersion.id,
        questionNumber: idx + 1,
        stem: qq.questionVersion.stem,
        plainStem: stripHtmlPlainText(qq.questionVersion.stem),
        type: qq.question.type,
        marks,
        topicName: qq.question.topic?.name ?? null,
        tags: qq.question.tags.map((t) => t.tag.name),
        hasExplanation: Boolean(qq.questionVersion.explanation?.trim()),
        hasMedia: Boolean(qq.questionVersion.mediaId),
        options: qq.questionVersion.options.map((o) => ({
          id: o.id,
          optionKey: o.optionKey,
          text: stripHtmlPlainText(o.text),
          isCorrect: o.isCorrect,
        })),
        sourceQuizId: quiz.id,
        sourceQuizTitle: quiz.title,
        sourceCourseId: qq.question.courseId,
        importStatus: determineImportStatus({
          sourceQuestionId: qq.questionId,
          sourceCourseId: qq.question.courseId,
          targetCourseId: input.targetCourseId,
          activeImportedSourceIds: input.activeImportedSourceIds,
        }),
      };
    });

    const totalMarks = Number(questions.reduce((sum, q) => sum + q.marks, 0).toFixed(2));
    const availableCount = questions.filter((q) => q.importStatus === "available").length;

    groups.push({
      id: quiz.id,
      title: quiz.title,
      status: quiz.status,
      courseId: quiz.course.id,
      courseCode: quiz.course.code,
      courseTitle: quiz.course.title,
      programName: quiz.course.program?.name ?? null,
      departmentId: quiz.course.department.id,
      departmentName: quiz.course.department.name,
      instructorName: quiz.creator.fullName,
      questionCount: questions.length,
      availableCount,
      totalMarks,
      questions,
    });
  }

  return groups;
}

export function filterActiveQuizImportGroups(
  groups: readonly ActiveQuizImportGroup[],
  filters: ActiveQuizImportFilters,
): ActiveQuizImportGroup[] {
  const quizQuery = filters.quizSearch.trim().toLowerCase();
  const questionQuery = filters.questionSearch.trim().toLowerCase();
  const result: ActiveQuizImportGroup[] = [];

  for (const group of groups) {
    if (filters.courseId !== "all" && group.courseId !== filters.courseId) continue;
    if (filters.departmentId !== "all" && group.departmentId !== filters.departmentId) continue;

    if (quizQuery) {
      const groupHaystack = [
        group.title,
        group.courseCode,
        group.courseTitle,
        group.departmentName,
        group.programName ?? "",
        group.instructorName,
      ]
        .join(" ")
        .toLowerCase();
      if (!groupHaystack.includes(quizQuery)) continue;
    }

    const matchingQuestions = group.questions.filter((q) => {
      if (filters.type !== "all" && q.type !== filters.type) return false;

      if (filters.importStatus === "available" && q.importStatus !== "available") return false;
      if (filters.importStatus === "imported" && q.importStatus === "available") return false;

      if (questionQuery) {
        const qHaystack = [
          q.plainStem,
          q.topicName ?? "",
          q.type.replaceAll("_", " "),
          ...q.tags,
          ...q.options.map((o) => o.text),
        ]
          .join(" ")
          .toLowerCase();
        if (!qHaystack.includes(questionQuery)) return false;
      }

      return true;
    });

    if (matchingQuestions.length > 0) {
      result.push({
        ...group,
        questions: matchingQuestions,
      });
    }
  }

  return result;
}

export function dedupeImportSelections(
  items: ReadonlyArray<{ sourceQuizId: string; sourceQuestionId: string }>,
): Array<{ sourceQuizId: string; sourceQuestionId: string }> {
  const seen = new Set<string>();
  const unique: Array<{ sourceQuizId: string; sourceQuestionId: string }> = [];
  for (const item of items) {
    if (!item.sourceQuestionId || seen.has(item.sourceQuestionId)) continue;
    seen.add(item.sourceQuestionId);
    unique.push(item);
  }
  return unique;
}
