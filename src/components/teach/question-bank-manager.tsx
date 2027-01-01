"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { ImportFromQuizzesPanel } from "@/components/teach/import-from-quizzes-panel";
import { QuestionRowActionsMenu } from "@/components/teach/question-row-actions-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface QuestionCourseOption {
  id: string;
  code: string;
  title: string;
  instructorNames?: string[];
  quizCount?: number;
}

export interface QuestionRow {
  id: string;
  type: string;
  difficulty: string;
  currentVersionNo: number;
  course: { id: string; code: string; title: string };
  topic: { name: string } | null;
  stem: string;
  marks: string;
  tags: string[];
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  SINGLE_CHOICE: "Single choice",
  MULTIPLE_CHOICE: "Multiple choice",
  TRUE_FALSE: "True / False",
  MATCHING: "Matching",
  ORDERING: "Ordering",
  FILL_IN_BLANK: "Fill in the blank",
  NUMERIC: "Numeric",
  SHORT_ANSWER: "Short answer",
  ESSAY: "Essay",
};

const TEMPLATE_CSV =
  "type,difficulty,marks,topic,stem,optionA,optionB,optionC,optionD,correct,explanation\n" +
  "SINGLE_CHOICE,MEDIUM,2,Basics,What is 2 + 2?,3,4,5,6,B,Basic arithmetic\n" +
  "TRUE_FALSE,MEDIUM,1,Networking,HTTP uses port 80 by default.,True,False,,,A,Standard HTTP port\n";

export function QuestionBankManager({
  courses,
  items,
  total = items.length,
  canEdit,
  canImportFromQuizzes = canEdit,
}: {
  courses: QuestionCourseOption[];
  items: QuestionRow[];
  total?: number;
  canEdit: boolean;
  canImportFromQuizzes?: boolean;
}) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showQuizImport, setShowQuizImport] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCourseId, setFilterCourseId] = useState("");
  const [filterInstructor, setFilterInstructor] = useState("");
  const [filterType, setFilterType] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [type, setType] = useState("SINGLE_CHOICE");
  const [marks, setMarks] = useState("1");
  const [stem, setStem] = useState("");
  const [explanation, setExplanation] = useState("");

  // SINGLE_CHOICE / MULTIPLE_CHOICE
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctKey, setCorrectKey] = useState("A");

  // TRUE_FALSE
  const [tfAnswer, setTfAnswer] = useState<"A" | "B">("A");

  // MATCHING (visual side-by-side pair builder)
  const [matchingPairs, setMatchingPairs] = useState<Array<{ prompt: string; match: string }>>([
    { prompt: "", match: "" },
    { prompt: "", match: "" },
  ]);

  // ORDERING (one item per line in correct order)
  const [orderingText, setOrderingText] = useState("");

  // FILL_IN_BLANK (accepted answers separated by comma or semicolon)
  const [blankAnswers, setBlankAnswers] = useState("");

  // NUMERIC
  const [numericValue, setNumericValue] = useState("");
  const [numericTolerance, setNumericTolerance] = useState("0.01");

  // SHORT_ANSWER
  const [shortAnswerHint, setShortAnswerHint] = useState("");

  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mediaName, setMediaName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    validCount: number;
    errorCount: number;
    rows: Array<{ rowNumber: number; type: string; stem: string; errors: string[] }>;
  } | null>(null);

  function downloadTemplate() {
    const blob = new Blob([`\uFEFF${TEMPLATE_CSV}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wpcsc-question-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImageUpload(file: File | null) {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/v1/media/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Image upload failed.");
      return;
    }
    setMediaId(data.media.id);
    setMediaName(data.media.originalName);
  }

  function buildPayloadOptionsAndKey(): {
    options: Array<{
      optionKey: string;
      text: string;
      isCorrect: boolean;
      weight: number;
      matchTarget?: string;
    }>;
    answerKey: Record<string, unknown> | null;
    validationError: string | null;
  } {
    if (type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE") {
      const raw = [
        { key: "A", text: optA },
        { key: "B", text: optB },
        { key: "C", text: optC },
        { key: "D", text: optD },
      ].filter((o) => o.text.trim().length > 0);
      if (raw.length < 2) {
        return {
          options: [],
          answerKey: null,
          validationError: "Provide at least Option A and Option B.",
        };
      }
      const correctKeys = correctKey
        .toUpperCase()
        .split(/[;,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const validKeys = new Set(raw.map((o) => o.key));
      const matched = correctKeys.filter((k) => validKeys.has(k));
      if (matched.length === 0) {
        return {
          options: [],
          answerKey: null,
          validationError: "Enter valid correct key(s) such as A or A,C.",
        };
      }
      if (type === "SINGLE_CHOICE" && matched.length > 1) {
        return {
          options: [],
          answerKey: null,
          validationError: "Single choice questions accept only one correct key (e.g. A).",
        };
      }
      return {
        options: raw.map((o) => ({
          optionKey: o.key,
          text: o.text.trim(),
          isCorrect: matched.includes(o.key),
          weight: 0,
        })),
        answerKey: null,
        validationError: null,
      };
    }

    if (type === "TRUE_FALSE") {
      return {
        options: [
          { optionKey: "A", text: "True", isCorrect: tfAnswer === "A", weight: 0 },
          { optionKey: "B", text: "False", isCorrect: tfAnswer === "B", weight: 0 },
        ],
        answerKey: null,
        validationError: null,
      };
    }

    if (type === "MATCHING") {
      const pairs = matchingPairs
        .map((p) => ({ text: p.prompt.trim(), matchTarget: p.match.trim() }))
        .filter((p) => p.text.length > 0 && p.matchTarget.length > 0);
      if (pairs.length < 2) {
        return {
          options: [],
          answerKey: null,
          validationError: "Fill in at least 2 complete matching pairs (Prompt and Match).",
        };
      }
      return {
        options: pairs.map((p, idx) => ({
          optionKey: `P${idx + 1}`,
          text: p.text,
          matchTarget: p.matchTarget,
          isCorrect: false,
          weight: 0,
        })),
        answerKey: null,
        validationError: null,
      };
    }

    if (type === "ORDERING") {
      const items = orderingText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (items.length < 2) {
        return {
          options: [],
          answerKey: null,
          validationError: "Enter at least 2 items (one per line) in the correct order.",
        };
      }
      return {
        options: items.map((text, idx) => ({
          optionKey: `O${idx + 1}`,
          text,
          isCorrect: false,
          weight: 0,
        })),
        answerKey: null,
        validationError: null,
      };
    }

    if (type === "FILL_IN_BLANK") {
      const accepted = blankAnswers
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) {
        return {
          options: [],
          answerKey: null,
          validationError: "Enter at least one accepted answer for Fill in the blank.",
        };
      }
      return {
        options: [],
        answerKey: { accepted },
        validationError: null,
      };
    }

    if (type === "NUMERIC") {
      const val = Number(numericValue);
      const tol = Number(numericTolerance || "0");
      if (numericValue.trim() === "" || Number.isNaN(val)) {
        return {
          options: [],
          answerKey: null,
          validationError: "Enter a valid numeric correct answer.",
        };
      }
      if (Number.isNaN(tol) || tol < 0) {
        return {
          options: [],
          answerKey: null,
          validationError: "Tolerance must be 0 or a positive number.",
        };
      }
      return {
        options: [],
        answerKey: { value: val, tolerance: tol },
        validationError: null,
      };
    }

    if (type === "SHORT_ANSWER") {
      return {
        options: [],
        answerKey: shortAnswerHint.trim() ? { modelAnswer: shortAnswerHint.trim() } : null,
        validationError: null,
      };
    }

    // ESSAY
    return { options: [], answerKey: null, validationError: null };
  }

  function resetForm() {
    setEditingId(null);
    setStem("");
    setExplanation("");
    setOptA("");
    setOptB("");
    setOptC("");
    setOptD("");
    setCorrectKey("A");
    setTfAnswer("A");
    setMatchingPairs([
      { prompt: "", match: "" },
      { prompt: "", match: "" },
    ]);
    setOrderingText("");
    setBlankAnswers("");
    setNumericValue("");
    setNumericTolerance("0.01");
    setShortAnswerHint("");
    setMediaId(null);
    setMediaName(null);
  }

  async function startEdit(id: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/questions/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.item) {
        setError(data?.error?.message ?? "Could not load question for editing.");
        return;
      }
      const q = data.item;
      const v = q.versions?.[0];
      if (!v) {
        setError("Question has no version to edit.");
        return;
      }
      resetForm();
      setEditingId(q.id);
      setCourseId(q.courseId);
      setType(q.type);
      setMarks(String(v.marks ?? "1"));
      setStem(String(v.stem ?? ""));
      setExplanation(String(v.explanation ?? ""));
      setMediaId(v.mediaId ?? null);
      setMediaName(v.mediaId ? "Attached image" : null);

      const opts = (v.options ?? []) as Array<{
        optionKey: string;
        text: string;
        isCorrect: boolean;
        matchTarget?: string | null;
      }>;
      if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
        setOptA(opts.find((o) => o.optionKey === "A")?.text ?? "");
        setOptB(opts.find((o) => o.optionKey === "B")?.text ?? "");
        setOptC(opts.find((o) => o.optionKey === "C")?.text ?? "");
        setOptD(opts.find((o) => o.optionKey === "D")?.text ?? "");
        setCorrectKey(
          opts
            .filter((o) => o.isCorrect)
            .map((o) => o.optionKey)
            .join(",") || "A",
        );
      } else if (q.type === "TRUE_FALSE") {
        const right = opts.find((o) => o.isCorrect)?.optionKey;
        setTfAnswer(right === "B" ? "B" : "A");
      } else if (q.type === "MATCHING") {
        const pairs = opts.map((o) => ({ prompt: o.text, match: o.matchTarget ?? "" }));
        setMatchingPairs(
          pairs.length >= 2
            ? pairs
            : [
                { prompt: "", match: "" },
                { prompt: "", match: "" },
              ],
        );
      } else if (q.type === "ORDERING") {
        setOrderingText(opts.map((o) => o.text).join("\n"));
      } else if (q.type === "FILL_IN_BLANK") {
        const key = (v.answerKeyJson ?? {}) as { accepted?: string[] };
        setBlankAnswers((key.accepted ?? []).join(", "));
      } else if (q.type === "NUMERIC") {
        const key = (v.answerKeyJson ?? {}) as { value?: number; tolerance?: number };
        setNumericValue(key.value !== undefined ? String(key.value) : "");
        setNumericTolerance(key.tolerance !== undefined ? String(key.tolerance) : "0.01");
      } else if (q.type === "SHORT_ANSWER") {
        const key = (v.answerKeyJson ?? {}) as { modelAnswer?: string };
        setShortAnswerHint(key.modelAnswer ?? "");
      }

      setShowCreate(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const { options, answerKey, validationError } = buildPayloadOptionsAndKey();
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const isEditing = editingId !== null;
      const res = await fetch(isEditing ? `/api/v1/questions/${editingId}` : "/api/v1/questions", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEditing ? {} : { courseId }),
          topicName: "",
          type,
          difficulty: "MEDIUM",
          marks: Number(marks),
          negativeMarks: 0,
          stem,
          explanation,
          mediaId,
          tags: [],
          options,
          answerKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not save question.");
        return;
      }
      setMessage(
        isEditing ? "Question updated (new version saved)." : "Question saved (version 1).",
      );
      resetForm();
      setShowCreate(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicate(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/questions/${id}/duplicate`, { method: "POST" });
    if (!res.ok) {
      const data = await res.json();
      setError(data?.error?.message ?? "Could not duplicate question.");
      return;
    }
    setMessage("Question duplicated.");
    router.refresh();
  }

  async function handleArchive(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/questions/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      setError(data?.error?.message ?? "Could not archive question.");
      return;
    }
    setMessage("Question archived.");
    router.refresh();
  }

  async function handleImport(mode: "preview" | "commit") {
    if (!importFile || !courseId) return;
    setError(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("courseId", courseId);
      fd.append("mode", mode);
      fd.append("file", importFile);
      const res = await fetch("/api/v1/questions/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Import failed.");
        return;
      }
      if (mode === "preview") {
        setImportPreview(data);
      } else {
        setMessage(`Imported ${data.importedCount} question(s).`);
        setImportPreview(null);
        setImportFile(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const instructorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      for (const name of c.instructorNames ?? []) {
        if (name.trim()) set.add(name.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [courses]);

  const visibleCourses = useMemo(() => {
    if (!filterInstructor) return courses;
    return courses.filter((c) => (c.instructorNames ?? []).includes(filterInstructor));
  }, [courses, filterInstructor]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterCourseId && item.course.id !== filterCourseId) return false;
      if (filterType && item.type !== filterType) return false;
      if (q) {
        const plainStem = item.stem.replace(/<[^>]+>/g, "").toLowerCase();
        if (!plainStem.includes(q) && !item.course.code.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterCourseId, filterType]);

  const visibleSelectedIds = filteredItems.filter((q) => selectedIds.has(q.id)).map((q) => q.id);
  const allVisibleSelected =
    filteredItems.length > 0 && visibleSelectedIds.length === filteredItems.length;

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const q of filteredItems) next.delete(q.id);
      } else {
        for (const q of filteredItems) next.add(q.id);
      }
      return next;
    });
  }

  async function handleBulkDelete() {
    if (visibleSelectedIds.length === 0) return;
    if (
      !window.confirm(
        `Delete (archive) ${visibleSelectedIds.length} selected question(s)? This removes them from the active question bank.`,
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    setError(null);
    setMessage(null);
    let deleted = 0;
    let lastError: string | null = null;
    try {
      for (const id of visibleSelectedIds) {
        const res = await fetch(`/api/v1/questions/${id}`, { method: "DELETE" });
        if (res.ok) {
          deleted += 1;
        } else {
          const data = await res.json().catch(() => ({}));
          lastError = data?.error?.message ?? "Could not delete question.";
        }
      }
      if (deleted > 0) {
        setMessage(`Deleted (archived) ${deleted} question(s).`);
        setSelectedIds(new Set());
        router.refresh();
      }
      if (lastError && deleted === 0) {
        setError(lastError);
      } else if (lastError) {
        setError(`Some questions could not be deleted: ${lastError}`);
      }
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Question bank</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {total} active question{total === 1 ? "" : "s"}
            {filteredItems.length !== items.length ? ` · ${filteredItems.length} shown` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={downloadTemplate}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>CSV template</span>
          </Button>
          {canImportFromQuizzes && courses.length > 0 ? (
            <Button
              variant={showQuizImport ? "primary" : "secondary"}
              onClick={() => {
                setShowQuizImport((v) => !v);
                setShowImport(false);
              }}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>{showQuizImport ? "Close quiz import" : "Import from Active Quizzes"}</span>
            </Button>
          ) : null}
          {canEdit && courses.length > 0 ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowImport((v) => !v);
                  setShowQuizImport(false);
                }}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{showImport ? "Close import" : "Import CSV / Excel"}</span>
              </Button>
              <Button
                onClick={() => {
                  if (showCreate) {
                    resetForm();
                    setShowCreate(false);
                  } else {
                    resetForm();
                    setShowCreate(true);
                  }
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{showCreate ? "Close form" : "New question"}</span>
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      {showCreate ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              aria-label="Course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              required
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Question type"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setError(null);
              }}
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <Input
              type="number"
              step="0.5"
              min="0.5"
              aria-label="Marks"
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              placeholder="Marks"
            />
          </div>

          <textarea
            rows={4}
            required
            value={stem}
            onChange={(e) => setStem(e.target.value)}
            placeholder={
              type === "FILL_IN_BLANK"
                ? "e.g. The capital of Ethiopia is _____."
                : "Question stem (supports sanitized HTML, <code>, math $...$, and Amharic Unicode)"
            }
            className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
          />

          {/* Type-specific Answer Editors */}
          {type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="Option A"
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                required
              />
              <Input
                placeholder="Option B"
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                required
              />
              <Input
                placeholder="Option C (optional)"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
              />
              <Input
                placeholder="Option D (optional)"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
              />
              <Input
                placeholder={
                  type === "SINGLE_CHOICE" ? "Correct key (e.g. A)" : "Correct keys (e.g. A,C)"
                }
                value={correctKey}
                onChange={(e) => setCorrectKey(e.target.value)}
                required
              />
            </div>
          ) : null}

          {type === "TRUE_FALSE" ? (
            <fieldset className="flex flex-wrap items-center gap-4 border-0 p-0">
              <legend className="mb-1 text-xs font-medium text-[var(--text-primary)]">
                Correct answer
              </legend>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="tf-answer"
                  checked={tfAnswer === "A"}
                  onChange={() => setTfAnswer("A")}
                  className="accent-[var(--brand-primary)]"
                />
                <span>True</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="tf-answer"
                  checked={tfAnswer === "B"}
                  onChange={() => setTfAnswer("B")}
                  className="accent-[var(--brand-primary)]"
                />
                <span>False</span>
              </label>
            </fieldset>
          ) : null}

          {type === "MATCHING" ? (
            <div className="space-y-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Matching pairs (students see shuffled matches)
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setMatchingPairs((prev) => [...prev, { prompt: "", match: "" }])}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add pair</span>
                </Button>
              </div>
              <div className="space-y-2">
                {matchingPairs.map((pair, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: ordered editable pair list
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      aria-label={`Pair ${idx + 1} prompt`}
                      placeholder={`Prompt ${idx + 1} (e.g. HTTP)`}
                      value={pair.prompt}
                      onChange={(e) =>
                        setMatchingPairs((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, prompt: e.target.value } : row,
                          ),
                        )
                      }
                      required={idx < 2}
                    />
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <Input
                      aria-label={`Pair ${idx + 1} match`}
                      placeholder={`Match ${idx + 1} (e.g. Port 80)`}
                      value={pair.match}
                      onChange={(e) =>
                        setMatchingPairs((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, match: e.target.value } : row,
                          ),
                        )
                      }
                      required={idx < 2}
                    />
                    {matchingPairs.length > 2 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove pair ${idx + 1}`}
                        onClick={() => setMatchingPairs((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {type === "ORDERING" ? (
            <div className="space-y-1">
              <label
                htmlFor="q-ordering"
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Items in the <strong>correct order</strong> (one per line — students see them
                shuffled)
              </label>
              <textarea
                id="q-ordering"
                rows={4}
                required
                value={orderingText}
                onChange={(e) => setOrderingText(e.target.value)}
                placeholder={
                  "Step 1: Requirements\nStep 2: Design\nStep 3: Implementation\nStep 4: Testing"
                }
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
              />
            </div>
          ) : null}

          {type === "FILL_IN_BLANK" ? (
            <div className="space-y-1">
              <label htmlFor="q-blank" className="text-xs font-medium text-[var(--text-primary)]">
                Accepted answer(s) (comma-separated, case-insensitive)
              </label>
              <Input
                id="q-blank"
                required
                value={blankAnswers}
                onChange={(e) => setBlankAnswers(e.target.value)}
                placeholder="e.g. Addis Ababa, Finfinne"
              />
            </div>
          ) : null}

          {type === "NUMERIC" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="q-num-val"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Correct numeric value
                </label>
                <Input
                  id="q-num-val"
                  type="number"
                  step="any"
                  required
                  value={numericValue}
                  onChange={(e) => setNumericValue(e.target.value)}
                  placeholder="e.g. 3.14"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="q-num-tol"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Tolerance (±)
                </label>
                <Input
                  id="q-num-tol"
                  type="number"
                  step="any"
                  min="0"
                  value={numericTolerance}
                  onChange={(e) => setNumericTolerance(e.target.value)}
                  placeholder="0.01"
                />
              </div>
            </div>
          ) : null}

          {type === "SHORT_ANSWER" ? (
            <div className="space-y-1">
              <label
                htmlFor="q-short-hint"
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Model answer / grading note (optional, manually graded)
              </label>
              <Input
                id="q-short-hint"
                value={shortAnswerHint}
                onChange={(e) => setShortAnswerHint(e.target.value)}
                placeholder="Key points for the instructor when grading"
              />
            </div>
          ) : null}

          {type === "ESSAY" ? (
            <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
              Essay questions are graded manually by the instructor in the grading queue.
            </p>
          ) : null}

          <textarea
            rows={2}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explanation (shown only after results are released)"
            className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
          />

          <div className="space-y-3">
            {mediaId ? (
              <div className="relative inline-flex items-center gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                {/* biome-ignore lint/performance/noImgElement: authenticated dynamic media preview */}
                <img
                  src={`/api/v1/media/${mediaId}`}
                  alt={mediaName ?? "Uploaded question image"}
                  className="h-20 w-auto max-w-[200px] rounded-[6px] object-contain"
                />
                <div className="pr-2 text-xs">
                  <p className="max-w-[180px] truncate font-medium text-[var(--text-primary)]">
                    {mediaName ?? "Image attached"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaId(null);
                      setMediaName(null);
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-red-700 hover:underline dark:text-red-400"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove image
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>{mediaId ? "Replace image" : "Attach image (PNG/JPEG/WebP)"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleImageUpload(e.target.files?.[0] ?? null)}
                />
              </label>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : editingId ? "Save changes" : "Save question"}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      {showQuizImport && canImportFromQuizzes && courses.length > 0 ? (
        <ImportFromQuizzesPanel
          courses={courses}
          defaultTargetCourseId={filterCourseId || courses[0]?.id}
          onImported={(summary) => {
            setError(null);
            setMessage(
              `Imported ${summary.importedCount} question(s) from active quizzes` +
                (summary.skippedCount > 0 ? ` (${summary.skippedCount} skipped)` : "") +
                ".",
            );
            router.refresh();
          }}
          onClose={() => setShowQuizImport(false)}
        />
      ) : null}

      {showImport && canEdit && courses.length > 0 ? (
        <div className="space-y-3 rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Import questions from CSV or Excel (.xlsx)
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Download the CSV template above, fill in rows, then preview before saving.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[180px] truncate">
                  {importFile ? importFile.name : "Choose .csv or .xlsx file"}
                </span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="sr-only"
                  onChange={(e) => {
                    setImportFile(e.target.files?.[0] ?? null);
                    setImportPreview(null);
                  }}
                />
              </label>
              <Button
                size="sm"
                variant="secondary"
                disabled={!importFile || busy}
                onClick={() => void handleImport("preview")}
              >
                Preview
              </Button>
              {importPreview && importPreview.validCount > 0 ? (
                <Button size="sm" disabled={busy} onClick={() => void handleImport("commit")}>
                  Save {importPreview.validCount} valid
                </Button>
              ) : null}
            </div>
          </div>
          {importPreview ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Valid: <strong className="text-emerald-700">{importPreview.validCount}</strong>{" "}
              &middot; Errors: <strong className="text-red-700">{importPreview.errorCount}</strong>
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Course-First View: pick a course before showing its questions */}
      {!filterCourseId ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Available courses — select a course to view its questions
            </p>
            {instructorOptions.length > 0 ? (
              <select
                aria-label="Filter courses by instructor"
                value={filterInstructor}
                onChange={(e) => setFilterInstructor(e.target.value)}
                className="h-9 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="">All instructors</option>
                {instructorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          {visibleCourses.length === 0 ? (
            <div className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              {courses.length === 0
                ? "No courses available."
                : "No courses match the selected instructor."}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleCourses.map((c) => {
                const count = items.filter((item) => item.course.id === c.id).length;
                const instructors = c.instructorNames ?? [];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFilterCourseId(c.id)}
                    className="group flex flex-col justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--bg-muted)]/40"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--brand-primary)]">
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          {c.code}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={count > 0 ? "info" : "neutral"}>{count} Q</Badge>
                          {(c.quizCount ?? 0) > 0 ? (
                            <Badge tone="success">{c.quizCount} quiz</Badge>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                        {c.title}
                      </p>
                      {instructors.length > 0 ? (
                        <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                          Instructor: {instructors.join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] group-hover:underline">
                      <span>View questions</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Selected Course Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFilterCourseId("");
                  setSearchQuery("");
                  setFilterType("");
                  setSelectedIds(new Set());
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All courses</span>
              </Button>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {courses.find((c) => c.id === filterCourseId)?.title ?? "Selected course"}
                </p>
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  {courses.find((c) => c.id === filterCourseId)?.code ?? ""}
                </p>
              </div>
            </div>
          </div>

          {/* Search & Type Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search questions…"
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter by question type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="">All types</option>
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Bulk Action Bar */}
          {canEdit && visibleSelectedIds.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] px-4 py-2.5">
              <div className="flex items-center gap-3 text-xs">
                <span className="font-semibold text-[var(--status-danger)]">
                  {visibleSelectedIds.length} selected
                </span>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setSelectedIds(new Set())}
                  className="text-[var(--text-secondary)] hover:underline disabled:opacity-50"
                >
                  Clear
                </button>
              </div>
              <Button
                size="sm"
                variant="danger"
                disabled={bulkDeleting}
                onClick={() => void handleBulkDelete()}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {bulkDeleting ? "Deleting..." : `Delete selected (${visibleSelectedIds.length})`}
                </span>
              </Button>
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)]">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {canEdit ? (
                    <th className="w-10 py-2.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label="Select all visible questions"
                        checked={allVisibleSelected}
                        disabled={filteredItems.length === 0 || bulkDeleting}
                        onChange={toggleAllVisible}
                        className="h-4 w-4 accent-[var(--brand-primary)]"
                      />
                    </th>
                  ) : null}
                  <th className={`py-2.5 pr-4 ${canEdit ? "" : "pl-4"}`}>Question</th>
                  <th className="py-2.5 pr-4">Course</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Marks</th>
                  {canEdit ? <th className="py-2.5 pr-4 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {filteredItems.map((q) => (
                  <tr
                    key={q.id}
                    className={`transition-colors ${
                      selectedIds.has(q.id)
                        ? "bg-[var(--brand-primary-soft)]/50"
                        : "hover:bg-[var(--bg-muted)]/60"
                    }`}
                  >
                    {canEdit ? (
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Select question ${q.stem.replace(/<[^>]+>/g, "").slice(0, 32)}`}
                          checked={selectedIds.has(q.id)}
                          disabled={bulkDeleting}
                          onChange={() => toggleOne(q.id)}
                          className="h-4 w-4 accent-[var(--brand-primary)]"
                        />
                      </td>
                    ) : null}
                    <td
                      className={`max-w-md truncate py-3 pr-4 font-medium text-[var(--text-primary)] ${canEdit ? "" : "pl-4"}`}
                    >
                      {q.stem.replace(/<[^>]+>/g, "")}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-[var(--text-secondary)]">
                      {q.course.code}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone="neutral">{QUESTION_TYPE_LABELS[q.type] ?? q.type}</Badge>
                    </td>
                    <td className="py-3 pr-4 tabular-nums">{q.marks}</td>
                    {canEdit ? (
                      <td className="py-3 pr-4 text-right">
                        <QuestionRowActionsMenu
                          label={q.stem.replace(/<[^>]+>/g, "").slice(0, 40)}
                          onEdit={() => void startEdit(q.id)}
                          onDuplicate={() => void handleDuplicate(q.id)}
                          onArchive={() => {
                            if (window.confirm("Delete (archive) this question?")) {
                              void handleArchive(q.id);
                            }
                          }}
                        />
                      </td>
                    ) : null}
                  </tr>
                ))}
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEdit ? 6 : 4}
                      className="py-10 text-center text-sm text-[var(--text-muted)]"
                    >
                      No questions found for this course.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
