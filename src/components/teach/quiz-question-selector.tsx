"use client";

import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Filter,
  FolderOpen,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  filterQuizQuestionGroups,
  type SelectableQuizGroup,
  type SelectionFilterValue,
} from "@/lib/quiz-question-groups";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  SINGLE_CHOICE: "Single Choice",
  MULTIPLE_CHOICE: "Multiple Choice",
  TRUE_FALSE: "True / False",
  MATCHING: "Matching",
  ORDERING: "Ordering",
  FILL_IN_BLANK: "Fill in Blank",
  NUMERIC: "Numeric",
  SHORT_ANSWER: "Short Answer",
  ESSAY: "Essay",
};

const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function formatType(type: string): string {
  return TYPE_LABELS[type] ?? type.replaceAll("_", " ");
}

function formatMarks(value: number): string {
  if (Number.isInteger(value)) return `${value} ${value === 1 ? "mark" : "marks"}`;
  return `${value.toFixed(2).replace(/\.?0+$/, "")} marks`;
}

function statusBadgeClasses(status: string, isCurrentQuiz: boolean): string {
  if (isCurrentQuiz) {
    return "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]";
  }
  switch (status) {
    case "PUBLISHED":
      return "bg-[var(--status-success-bg)] text-[var(--status-success)]";
    case "APPROVED":
      return "bg-sky-50 text-sky-700";
    case "SUBMITTED":
      return "bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
    case "CLOSED":
      return "bg-[var(--bg-muted)] text-[var(--text-secondary)]";
    case "REJECTED":
      return "bg-[var(--status-danger-bg)] text-[var(--status-danger)]";
    default:
      return "bg-[var(--bg-muted)] text-[var(--text-muted)]";
  }
}

export function QuizQuestionSelector({
  groups,
  selectedQuestionIds,
  onChangeSelected,
}: {
  groups: SelectableQuizGroup[];
  selectedQuestionIds: string[];
  onChangeSelected: (nextIds: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [quizFilter, setQuizFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [courseFilter, setCourseFilter] = useState("all");
  const [selectionFilter, setSelectionFilter] = useState<SelectionFilterValue>("all");

  const [expandedQuizIds, setExpandedQuizIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    const current = groups.find((g) => g.isCurrentQuiz);
    if (current) {
      initial.add(current.id);
    } else if (groups[0]) {
      initial.add(groups[0].id);
    }
    return initial;
  });

  const selectedSet = useMemo(() => new Set(selectedQuestionIds), [selectedQuestionIds]);

  const { courseOptions, typeOptions, totalUniqueMarks, totalUniqueAvailable } = useMemo(() => {
    const coursesMap = new Map<string, string>();
    const typesSet = new Set<string>();
    const marksByQuestionId = new Map<string, number>();

    for (const group of groups) {
      if (!group.isUnassignedGroup) {
        coursesMap.set(group.courseId, `${group.courseCode} — ${group.courseTitle}`);
      }
      for (const q of group.questions) {
        coursesMap.set(q.courseId, `${q.courseCode} — ${q.courseTitle}`);
        typesSet.add(q.type);
        if (!marksByQuestionId.has(q.questionId)) {
          marksByQuestionId.set(q.questionId, q.marks);
        }
      }
    }

    let selectedMarks = 0;
    for (const id of selectedQuestionIds) {
      selectedMarks += marksByQuestionId.get(id) ?? 0;
    }

    return {
      courseOptions: Array.from(coursesMap.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      typeOptions: Array.from(typesSet).sort(),
      totalUniqueMarks: Number(selectedMarks.toFixed(2)),
      totalUniqueAvailable: marksByQuestionId.size,
    };
  }, [groups, selectedQuestionIds]);

  const filteredGroups = useMemo(
    () =>
      filterQuizQuestionGroups(groups, selectedSet, {
        search,
        quizId: quizFilter,
        type: typeFilter,
        courseId: courseFilter,
        selection: selectionFilter,
      }),
    [courseFilter, groups, quizFilter, search, selectedSet, selectionFilter, typeFilter],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    quizFilter !== "all" ||
    typeFilter !== "all" ||
    courseFilter !== "all" ||
    selectionFilter !== "all";

  function clearFilters() {
    setSearch("");
    setQuizFilter("all");
    setTypeFilter("all");
    setCourseFilter("all");
    setSelectionFilter("all");
  }

  function toggleExpand(groupId: string) {
    setExpandedQuizIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  function expandAll() {
    setExpandedQuizIds(new Set(filteredGroups.map((g) => g.id)));
  }

  function collapseAll() {
    setExpandedQuizIds(new Set());
  }

  function toggleQuestion(questionId: string) {
    if (selectedSet.has(questionId)) {
      onChangeSelected(selectedQuestionIds.filter((id) => id !== questionId));
    } else {
      onChangeSelected([...selectedQuestionIds, questionId]);
    }
  }

  function toggleGroupSelection(group: SelectableQuizGroup) {
    const groupIds = Array.from(new Set(group.questions.map((q) => q.questionId)));
    if (groupIds.length === 0) return;
    const allSelected = groupIds.every((id) => selectedSet.has(id));
    if (allSelected) {
      const removeSet = new Set(groupIds);
      onChangeSelected(selectedQuestionIds.filter((id) => !removeSet.has(id)));
    } else {
      const next = [...selectedQuestionIds];
      const existing = new Set(next);
      for (const id of groupIds) {
        if (!existing.has(id)) {
          existing.add(id);
          next.push(id);
        }
      }
      onChangeSelected(next);
    }
  }

  function selectAllVisible() {
    const next = [...selectedQuestionIds];
    const existing = new Set(next);
    for (const group of filteredGroups) {
      for (const q of group.questions) {
        if (!existing.has(q.questionId)) {
          existing.add(q.questionId);
          next.push(q.questionId);
        }
      }
    }
    onChangeSelected(next);
  }

  const autoExpandForSearch = hasActiveFilters;

  return (
    <div className="space-y-4 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Select Questions{" "}
            <span className="ml-1 inline-flex items-center rounded-full bg-[var(--brand-primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-primary)]">
              {selectedQuestionIds.length} selected
            </span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {totalUniqueAvailable} unique {totalUniqueAvailable === 1 ? "question" : "questions"}{" "}
            available across {groups.filter((g) => !g.isUnassignedGroup).length} existing quizzes
            {selectedQuestionIds.length > 0 ? ` · Total: ${formatMarks(totalUniqueMarks)}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
          {filteredGroups.length > 0 ? (
            <>
              <button
                type="button"
                onClick={expandAll}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
              >
                Collapse all
              </button>
              <span className="text-[var(--border-strong)]" aria-hidden="true">
                |
              </span>
              <button
                type="button"
                onClick={selectAllVisible}
                className="text-[var(--brand-primary)] hover:underline"
              >
                Select visible
              </button>
            </>
          ) : null}
          {selectedQuestionIds.length > 0 ? (
            <button
              type="button"
              onClick={() => onChangeSelected([])}
              className="text-[var(--status-danger)] hover:underline"
            >
              Clear selection
            </button>
          ) : null}
        </div>
      </div>

      {/* Search and Filters */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search question text..."
            aria-label="Search questions"
            className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-9 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <select
          value={quizFilter}
          onChange={(e) => setQuizFilter(e.target.value)}
          aria-label="Filter by quiz"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All quizzes</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.isUnassignedGroup ? g.title : `${g.title} — ${g.courseCode} (${g.questionCount})`}
            </option>
          ))}
        </select>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          aria-label="Filter by course"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All courses</option>
          {courseOptions.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by question type"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All question types</option>
          {typeOptions.map((type) => (
            <option key={type} value={type}>
              {formatType(type)}
            </option>
          ))}
        </select>

        <select
          value={selectionFilter}
          onChange={(e) => setSelectionFilter(e.target.value as SelectionFilterValue)}
          aria-label="Filter by selection status"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All statuses</option>
          <option value="selected">Selected only</option>
          <option value="unselected">Unselected only</option>
        </select>
      </div>

      {hasActiveFilters ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden="true" />
            Showing {filteredGroups.reduce((sum, g) => sum + g.questions.length, 0)} matching{" "}
            {filteredGroups.reduce((sum, g) => sum + g.questions.length, 0) === 1
              ? "question"
              : "questions"}{" "}
            in {filteredGroups.length} {filteredGroups.length === 1 ? "group" : "groups"}
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 font-medium text-[var(--brand-primary)] hover:underline"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </button>
        </div>
      ) : null}

      {/* Expandable Quiz Groups */}
      {groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-10 text-center">
          <FolderOpen className="mb-2 h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No existing quizzes or questions available
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
            Add questions to your Question Bank or create another quiz in an assigned course to
            select questions from it here.
          </p>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-8 text-center">
          <Search className="mb-2 h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No questions match your current filters
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 text-xs font-medium text-[var(--brand-primary)] hover:underline"
          >
            Reset search & filters
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGroups.map((group) => {
            const isExpanded = autoExpandForSearch || expandedQuizIds.has(group.id);
            const uniqueGroupIds = Array.from(new Set(group.questions.map((q) => q.questionId)));
            const selectedInGroup = uniqueGroupIds.filter((id) => selectedSet.has(id)).length;
            const allGroupSelected =
              uniqueGroupIds.length > 0 && selectedInGroup === uniqueGroupIds.length;

            return (
              <div
                key={group.id}
                className={cn(
                  "overflow-hidden rounded-[10px] border bg-[var(--bg-surface)] transition-colors",
                  group.isCurrentQuiz
                    ? "border-[var(--brand-primary)]/40"
                    : "border-[var(--border-subtle)]",
                )}
              >
                {/* Quiz Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 hover:bg-[var(--bg-muted)]/50">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(group.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <span className="mt-0.5 text-[var(--text-muted)]">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {group.title}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                            statusBadgeClasses(group.status, group.isCurrentQuiz),
                          )}
                        >
                          {group.isCurrentQuiz
                            ? "This Quiz"
                            : group.isUnassignedGroup
                              ? "Bank"
                              : group.status}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          {group.isUnassignedGroup
                            ? group.courseTitle
                            : `${group.courseCode} — ${group.courseTitle}`}
                        </span>
                        <span>
                          {group.questionCount}{" "}
                          {group.questionCount === 1 ? "question" : "questions"}
                        </span>
                        <span>{formatMarks(group.totalMarks)}</span>
                        {selectedInGroup > 0 ? (
                          <span className="font-medium text-[var(--brand-primary)]">
                            {selectedInGroup} selected
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>

                  {group.questions.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggleGroupSelection(group)}
                      className="shrink-0 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                    >
                      {allGroupSelected ? "Deselect all" : "Select all"}
                    </button>
                  ) : null}
                </div>

                {/* Expanded Questions List */}
                {isExpanded ? (
                  <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {group.questions.length === 0 ? (
                      <p className="px-4 py-4 text-xs text-[var(--text-muted)]">
                        No questions have been added to this quiz yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {group.questions.map((q) => {
                          const isSelected = selectedSet.has(q.questionId);
                          return (
                            <label
                              key={`${group.id}-${q.questionId}`}
                              className={cn(
                                "flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-muted)]/50",
                                isSelected && "bg-[var(--brand-primary-soft)]/35",
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleQuestion(q.questionId)}
                                className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand-primary)]"
                              />
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="text-sm font-medium leading-snug text-[var(--text-primary)]">
                                    <span className="mr-1.5 text-xs font-semibold text-[var(--text-muted)]">
                                      Q{q.questionNumber}.
                                    </span>
                                    {q.plainStem || "(Untitled question)"}
                                  </p>
                                  <span className="shrink-0 rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                    {formatMarks(q.marks)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                                    {formatType(q.type)}
                                  </span>
                                  <span className="text-[var(--text-muted)]">
                                    {q.quizTitle} · {q.courseCode}
                                  </span>
                                  {q.alreadyInCurrentQuiz ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 font-medium text-[var(--status-success)]">
                                      <Check className="h-3 w-3" aria-hidden="true" />
                                      In this quiz
                                    </span>
                                  ) : isSelected ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-primary-soft)] px-2 py-0.5 font-medium text-[var(--brand-primary)]">
                                      <Check className="h-3 w-3" aria-hidden="true" />
                                      Selected
                                    </span>
                                  ) : (
                                    <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                                      Not selected
                                    </span>
                                  )}
                                </div>

                                {q.options.length > 0 ? (
                                  <ul className="mt-1.5 grid gap-1 pt-0.5 sm:grid-cols-2">
                                    {q.options.map((opt, optIdx) => (
                                      <li
                                        key={opt.id}
                                        className={cn(
                                          "flex items-start gap-1.5 rounded-[6px] border px-2 py-1 text-xs",
                                          opt.isCorrect
                                            ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)]/50 text-[var(--text-primary)]"
                                            : "border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 text-[var(--text-secondary)]",
                                        )}
                                      >
                                        <span className="shrink-0 font-semibold">
                                          {OPTION_LETTERS[optIdx] ?? opt.optionKey}.
                                        </span>
                                        <span className="min-w-0 flex-1 break-words">
                                          {opt.text}
                                        </span>
                                        {opt.isCorrect ? (
                                          <Check
                                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-success)]"
                                            aria-label="Correct option"
                                          />
                                        ) : null}
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-[var(--text-muted)]">
        Selecting or deselecting questions only updates this quiz. Other quizzes and active student
        attempts are never modified. Duplicate questions are automatically prevented.
      </p>
    </div>
  );
}
