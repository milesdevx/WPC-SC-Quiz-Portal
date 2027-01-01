"use client";

import {
  AlertCircle,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  GraduationCap,
  ImageIcon,
  Loader2,
  MessageSquareText,
  Search,
  User,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type ActiveQuizImportGroup,
  filterActiveQuizImportGroups,
  type ImportStatusFilter,
} from "@/lib/question-bank-import";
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

export function ImportFromQuizzesPanel({
  courses,
  defaultTargetCourseId,
  onImported,
  onClose,
}: {
  courses: Array<{ id: string; code: string; title: string }>;
  defaultTargetCourseId?: string;
  onImported: (summary: { importedCount: number; skippedCount: number }) => void;
  onClose: () => void;
}) {
  const [targetCourseId, setTargetCourseId] = useState(
    () => defaultTargetCourseId || courses[0]?.id || "",
  );
  const [groups, setGroups] = useState<ActiveQuizImportGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<{
    importedCount: number;
    skippedCount: number;
  } | null>(null);

  const [quizSearch, setQuizSearch] = useState("");
  const [questionSearch, setQuestionSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [importStatusFilter, setImportStatusFilter] = useState<ImportStatusFilter>("all");

  const [expandedQuizIds, setExpandedQuizIds] = useState<Set<string>>(new Set());
  // Maps sourceQuestionId -> sourceQuizId (deduplicates automatically across quizzes)
  const [selectedMap, setSelectedMap] = useState<Map<string, string>>(new Map());
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  const loadQuizzes = useCallback(async (courseId: string) => {
    if (!courseId) {
      setGroups([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/questions/import-from-quizzes?targetCourseId=${encodeURIComponent(courseId)}`,
        { cache: "no-store" },
      );
      const data = (await res.json().catch(() => null)) as {
        groups?: ActiveQuizImportGroup[];
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not load active quizzes.");
        setGroups([]);
        return;
      }
      const nextGroups = Array.isArray(data?.groups) ? data.groups : [];
      setGroups(nextGroups);
      setExpandedQuizIds((prev) => {
        if (prev.size > 0) return prev;
        return nextGroups[0] ? new Set([nextGroups[0].id]) : new Set();
      });
    } catch {
      setError("Network error while loading active quizzes.");
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedMap(new Map());
    setResultBanner(null);
    void loadQuizzes(targetCourseId);
  }, [loadQuizzes, targetCourseId]);

  const { courseOptions, departmentOptions, typeOptions } = useMemo(() => {
    const courseOpts = new Map<string, string>();
    const deptOpts = new Map<string, string>();
    const typeOpts = new Set<string>();
    for (const g of groups) {
      courseOpts.set(g.courseId, `${g.courseCode} — ${g.courseTitle}`);
      deptOpts.set(g.departmentId, g.departmentName);
      for (const q of g.questions) {
        typeOpts.add(q.type);
      }
    }
    return {
      courseOptions: Array.from(courseOpts.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      departmentOptions: Array.from(deptOpts.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      typeOptions: Array.from(typeOpts).sort(),
    };
  }, [groups]);

  const filteredGroups = useMemo(
    () =>
      filterActiveQuizImportGroups(groups, {
        quizSearch,
        questionSearch,
        courseId: courseFilter,
        departmentId: departmentFilter,
        type: typeFilter,
        importStatus: importStatusFilter,
      }),
    [
      courseFilter,
      departmentFilter,
      groups,
      importStatusFilter,
      questionSearch,
      quizSearch,
      typeFilter,
    ],
  );

  const hasActiveFilters =
    quizSearch.trim().length > 0 ||
    questionSearch.trim().length > 0 ||
    courseFilter !== "all" ||
    departmentFilter !== "all" ||
    typeFilter !== "all" ||
    importStatusFilter !== "all";

  function clearFilters() {
    setQuizSearch("");
    setQuestionSearch("");
    setCourseFilter("all");
    setDepartmentFilter("all");
    setTypeFilter("all");
    setImportStatusFilter("all");
  }

  function toggleExpand(quizId: string) {
    setExpandedQuizIds((prev) => {
      const next = new Set(prev);
      if (next.has(quizId)) next.delete(quizId);
      else next.add(quizId);
      return next;
    });
  }

  function toggleQuestion(sourceQuizId: string, sourceQuestionId: string) {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(sourceQuestionId)) next.delete(sourceQuestionId);
      else next.set(sourceQuestionId, sourceQuizId);
      return next;
    });
  }

  function toggleSelectQuizAll(group: ActiveQuizImportGroup) {
    const importable = group.questions.filter((q) => q.importStatus === "available");
    if (importable.length === 0) return;
    const allSelected = importable.every((q) => selectedMap.has(q.questionId));
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        for (const q of importable) next.delete(q.questionId);
      } else {
        for (const q of importable) {
          if (!next.has(q.questionId)) next.set(q.questionId, group.id);
        }
      }
      return next;
    });
  }

  const selectedCount = selectedMap.size;
  const selectedQuizNames = useMemo(() => {
    const quizIds = new Set(selectedMap.values());
    return groups.filter((g) => quizIds.has(g.id)).map((g) => g.title);
  }, [groups, selectedMap]);

  const targetCourseObj = courses.find((c) => c.id === targetCourseId);

  async function handleConfirmImport() {
    if (!targetCourseId || selectedMap.size === 0 || importing) return;
    setImporting(true);
    setError(null);
    setResultBanner(null);
    try {
      const items = Array.from(selectedMap.entries()).map(([sourceQuestionId, sourceQuizId]) => ({
        sourceQuizId,
        sourceQuestionId,
      }));
      const res = await fetch("/api/v1/questions/import-from-quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetCourseId, items }),
      });
      const data = (await res.json().catch(() => null)) as {
        importedCount?: number;
        skippedCount?: number;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not import selected questions.");
        setShowConfirmDialog(false);
        return;
      }

      const summary = {
        importedCount: data?.importedCount ?? 0,
        skippedCount: data?.skippedCount ?? 0,
      };
      setShowConfirmDialog(false);
      setSelectedMap(new Map());
      setResultBanner(summary);
      await loadQuizzes(targetCourseId);
      onImported(summary);
    } catch {
      setError("Network error while importing questions.");
      setShowConfirmDialog(false);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Import Questions from Active Quizzes
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Browse published quizzes you are authorized to access and import independent copies into
            your Question Bank. Original quizzes and student attempts are never modified.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close import from active quizzes"
          className="rounded-[6px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Target Course Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="import-quiz-target-course"
            className="text-xs font-semibold text-[var(--text-primary)]"
          >
            Import into course:
          </label>
          <select
            id="import-quiz-target-course"
            value={targetCourseId}
            onChange={(e) => setTargetCourseId(e.target.value)}
            className="h-9 min-w-[220px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--brand-primary-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--brand-primary)]">
            {selectedCount} selected
          </span>
          <Button
            size="sm"
            disabled={selectedCount === 0 || importing}
            onClick={() => setShowConfirmDialog(true)}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Selected{selectedCount > 0 ? ` (${selectedCount})` : ""}</span>
          </Button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {resultBanner ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] p-3 text-xs text-[var(--status-success)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Imported <strong>{resultBanner.importedCount}</strong>{" "}
            {resultBanner.importedCount === 1 ? "question" : "questions"}
            {resultBanner.skippedCount > 0
              ? ` · Skipped ${resultBanner.skippedCount} duplicate / unavailable`
              : ""}
            . Source quizzes remain unchanged.
          </span>
          <button
            type="button"
            onClick={() => setResultBanner(null)}
            className="text-xs underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Search & Filters */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={quizSearch}
            onChange={(e) => setQuizSearch(e.target.value)}
            placeholder="Search quiz title..."
            aria-label="Search by quiz title"
            className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-2.5 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={questionSearch}
            onChange={(e) => setQuestionSearch(e.target.value)}
            placeholder="Search question text..."
            aria-label="Search by question text"
            className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-2.5 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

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
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          aria-label="Filter by department"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All departments</option>
          {departmentOptions.map(([id, label]) => (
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
          value={importStatusFilter}
          onChange={(e) => setImportStatusFilter(e.target.value as ImportStatusFilter)}
          aria-label="Filter by import status"
          className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
        >
          <option value="all">All import statuses</option>
          <option value="available">Ready to import</option>
          <option value="imported">Already in bank / imported</option>
        </select>
      </div>

      {hasActiveFilters ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>
            Showing {filteredGroups.length} matching{" "}
            {filteredGroups.length === 1 ? "quiz" : "quizzes"}
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="font-medium text-[var(--brand-primary)] hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : null}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-10 text-sm text-[var(--text-muted)]">
          <Loader2
            className="h-4 w-4 animate-spin text-[var(--brand-primary)]"
            aria-hidden="true"
          />
          <span>Loading published quizzes...</span>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-10 text-center">
          <FolderOpen className="mb-2 h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No active or published quizzes available
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
            Published quizzes in courses you are authorized to access will appear here once they
            contain questions.
          </p>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-8 text-center">
          <Search className="mb-2 h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No quizzes or questions match your filters
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 text-xs font-medium text-[var(--brand-primary)] hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGroups.map((group) => {
            const isExpanded = hasActiveFilters || expandedQuizIds.has(group.id);
            const importableInGroup = group.questions.filter((q) => q.importStatus === "available");
            const selectedInGroup = importableInGroup.filter((q) =>
              selectedMap.has(q.questionId),
            ).length;
            const allImportableSelected =
              importableInGroup.length > 0 && selectedInGroup === importableInGroup.length;

            return (
              <div
                key={group.id}
                className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                {/* Quiz Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-[var(--bg-muted)]/40">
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
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {group.title}
                        </span>
                        <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-success)]">
                          Active / Published
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          {group.courseCode} — {group.courseTitle}
                        </span>
                        {group.programName ? (
                          <span className="inline-flex items-center gap-1">
                            <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                            {group.programName}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {group.departmentName}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5" aria-hidden="true" />
                          {group.instructorName}
                        </span>
                        <span>
                          {group.questionCount}{" "}
                          {group.questionCount === 1 ? "question" : "questions"} ·{" "}
                          {formatMarks(group.totalMarks)}
                        </span>
                        {selectedInGroup > 0 ? (
                          <span className="font-semibold text-[var(--brand-primary)]">
                            {selectedInGroup} selected
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>

                  {importableInGroup.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggleSelectQuizAll(group)}
                      className="shrink-0 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                    >
                      {allImportableSelected ? "Deselect quiz" : "Select all in quiz"}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                      All in bank
                    </span>
                  )}
                </div>

                {/* Expanded Questions */}
                {isExpanded ? (
                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {group.questions.map((q) => {
                      const isAvailable = q.importStatus === "available";
                      const isSelected = selectedMap.has(q.questionId);

                      return (
                        <label
                          key={`${group.id}-${q.questionId}`}
                          className={cn(
                            "flex items-start gap-3 px-4 py-3 transition-colors",
                            isAvailable
                              ? "cursor-pointer hover:bg-[var(--bg-muted)]/40"
                              : "cursor-not-allowed bg-[var(--bg-muted)]/25 opacity-80",
                            isSelected && "bg-[var(--brand-primary-soft)]/35",
                          )}
                        >
                          <input
                            type="checkbox"
                            disabled={!isAvailable}
                            checked={isSelected}
                            onChange={() => toggleQuestion(group.id, q.questionId)}
                            className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand-primary)] disabled:cursor-not-allowed"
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
                              {q.topicName ? (
                                <span className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                                  Topic: {q.topicName}
                                </span>
                              ) : null}
                              {q.hasExplanation ? (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[var(--text-muted)]"
                                  title="Includes explanation"
                                >
                                  <MessageSquareText className="h-3 w-3" aria-hidden="true" />
                                  Explanation
                                </span>
                              ) : null}
                              {q.hasMedia ? (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[var(--text-muted)]"
                                  title="Includes attachment"
                                >
                                  <ImageIcon className="h-3 w-3" aria-hidden="true" />
                                  Media
                                </span>
                              ) : null}
                              {q.importStatus === "already_in_bank" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-muted)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  Already in course bank
                                </span>
                              ) : q.importStatus === "already_imported" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 font-medium text-[var(--status-success)]">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  Already imported
                                </span>
                              ) : isSelected ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-primary-soft)] px-2 py-0.5 font-medium text-[var(--brand-primary)]">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  Selected for import
                                </span>
                              ) : (
                                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                                  Available to import
                                </span>
                              )}
                            </div>

                            {q.options.length > 0 ? (
                              <ul className="mt-1 grid gap-1 pt-0.5 sm:grid-cols-2">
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
                                    <span className="min-w-0 flex-1 break-words">{opt.text}</span>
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
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Dialog */}
      {showConfirmDialog ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-import-quiz-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div>
              <h3
                id="confirm-import-quiz-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Confirm Question Import
              </h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Import{" "}
                <strong>
                  {selectedCount} {selectedCount === 1 ? "question" : "questions"}
                </strong>{" "}
                into{" "}
                <strong>
                  {targetCourseObj
                    ? `${targetCourseObj.code} — ${targetCourseObj.title}`
                    : "this course"}
                </strong>
                ?
              </p>
            </div>

            {selectedQuizNames.length > 0 ? (
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3 text-xs text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">Source quizzes:</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {selectedQuizNames.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-xs text-[var(--text-muted)]">
              Independent copies will be created preserving text, choices, correct answers, marks,
              explanations, attachments, and topics. Source quizzes and active attempts will not be
              modified.
            </p>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={importing}
                onClick={() => setShowConfirmDialog(false)}
              >
                Cancel
              </Button>
              <Button type="button" disabled={importing} onClick={() => void handleConfirmImport()}>
                {importing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <span>Confirm Import</span>
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
