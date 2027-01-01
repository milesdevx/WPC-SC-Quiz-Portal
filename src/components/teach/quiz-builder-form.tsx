"use client";

import { AlertCircle, Calendar, CheckCircle2, Eye, EyeOff, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CourseOpt {
  id: string;
  code: string;
  title: string;
  sections: Array<{ id: string; code: string; name: string }>;
  questions: Array<{ id: string; stem: string; type: string; difficulty: string }>;
}

export function QuizBuilderForm({ courses }: { courses: CourseOpt[] }) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [selectionMode, setSelectionMode] = useState<"FIXED" | "RANDOM">("FIXED");
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [passMarkPercent, setPassMarkPercent] = useState("50");
  const [accessCode, setAccessCode] = useState("");
  const [showAccessCode, setShowAccessCode] = useState(false);
  const openAtRef = useRef<HTMLInputElement>(null);
  const closeAtRef = useRef<HTMLInputElement>(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [lockSingleSession, setLockSingleSession] = useState(false);
  const [resultReleasePolicy, setResultReleasePolicy] = useState("AFTER_CLOSE");
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(
    courses[0]?.sections[0] ? [courses[0].sections[0].id] : [],
  );
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [randomCount, setRandomCount] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeCourse = courses.find((c) => c.id === courseId) ?? null;

  function toggleItem(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const openDate = new Date(openAt);
    const closeDate = new Date(closeAt);
    if (Number.isNaN(openDate.getTime()) || Number.isNaN(closeDate.getTime())) {
      setError("Please select valid opening and closing dates.");
      return;
    }
    if (closeDate <= openDate) {
      setError("Closing time must be after opening time.");
      return;
    }
    if (selectedSectionIds.length === 0) {
      setError("Please assign at least one section.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/v1/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          title,
          instructions,
          selectionMode,
          randomRules: selectionMode === "RANDOM" ? [{ count: Number(randomCount) }] : undefined,
          openAt: openDate.toISOString(),
          closeAt: closeDate.toISOString(),
          durationMinutes: Number(durationMinutes),
          maxAttempts: Number(maxAttempts),
          passMarkPercent: Number(passMarkPercent),
          accessCode: accessCode || undefined,
          shuffleQuestions,
          shuffleOptions,
          lockSingleSession,
          allowNegativeMarking: false,
          allowPartialCredit: false,
          resultReleasePolicy,
          sectionIds: selectedSectionIds,
          questionIds: selectionMode === "FIXED" ? selectedQuestionIds : [],
        }),
      });
      const contentType = res.headers.get("content-type") ?? "";
      const data = contentType.includes("application/json") ? await res.json() : null;
      if (!res.ok) {
        setError(data?.error?.message ?? `Failed to create quiz (HTTP ${res.status}).`);
        return;
      }
      if (!data?.item?.id) {
        setError("Unexpected response from server while creating quiz.");
        return;
      }
      router.push(`/teach/quizzes/${data.item.id}/preview`);
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (courses.length === 0) {
    return (
      <p className="text-sm text-[var(--text-secondary)]">
        No assigned courses found. Ask an administrator to assign you to a course section first.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="qz-course" className="block text-sm font-medium">
            Course
          </label>
          <select
            id="qz-course"
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              const c = courses.find((x) => x.id === e.target.value);
              setSelectedSectionIds(c?.sections[0] ? [c.sections[0].id] : []);
              setSelectedQuestionIds([]);
            }}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="qz-title" className="block text-sm font-medium">
            Quiz title
          </label>
          <Input id="qz-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="qz-instructions" className="block text-sm font-medium">
          Instructions
        </label>
        <textarea
          id="qz-instructions"
          rows={3}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
        />
      </div>

      {/* Schedule & Timing */}
      <section className="space-y-4 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Schedule &amp; timing</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="qz-open"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Open time <span className="text-[var(--status-danger)]">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={openAtRef}
                id="qz-open"
                type="datetime-local"
                min="2020-01-01T00:00"
                max="2099-12-31T23:59"
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
                required
                className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Open start time picker"
                onClick={() => openAtRef.current?.showPicker?.()}
                className="h-10 shrink-0 px-2.5"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="qz-close"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Close time <span className="text-[var(--status-danger)]">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={closeAtRef}
                id="qz-close"
                type="datetime-local"
                min={openAt || "2020-01-01T00:00"}
                max="2099-12-31T23:59"
                value={closeAt}
                onChange={(e) => setCloseAt(e.target.value)}
                required
                className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Open close time picker"
                onClick={() => closeAtRef.current?.showPicker?.()}
                className="h-10 shrink-0 px-2.5"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="qz-duration"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Duration (minutes) <span className="text-[var(--status-danger)]">*</span>
            </label>
            <Input
              id="qz-duration"
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="qz-attempts"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Max attempts <span className="text-[var(--status-danger)]">*</span>
            </label>
            <Input
              id="qz-attempts"
              type="number"
              min={1}
              max={10}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(e.target.value)}
              required
            />
          </div>
        </div>
      </section>

      {/* Scoring & Security */}
      <section className="space-y-4 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Scoring &amp; security</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="qz-pass"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Pass mark (%)
            </label>
            <Input
              id="qz-pass"
              type="number"
              min={0}
              max={100}
              value={passMarkPercent}
              onChange={(e) => setPassMarkPercent(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="qz-code"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Exam password (optional)
            </label>
            <div className="relative">
              <Input
                id="qz-code"
                type={showAccessCode ? "text" : "password"}
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Min 4 chars"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowAccessCode((v) => !v)}
                aria-label={showAccessCode ? "Hide exam password" : "Show exam password"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showAccessCode ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="qz-release"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Result release
            </label>
            <select
              id="qz-release"
              value={resultReleasePolicy}
              onChange={(e) => setResultReleasePolicy(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="AFTER_SUBMISSION">After submission</option>
              <option value="AFTER_CLOSE">After close time</option>
              <option value="MANUAL">Manual release</option>
            </select>
          </div>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 transition-colors hover:border-[var(--brand-primary)]">
          <input
            type="checkbox"
            checked={lockSingleSession}
            onChange={(e) => setLockSingleSession(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">
              Block Concurrent Sessions
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              Prevents students from accessing the same quiz attempt simultaneously from multiple
              devices, browsers, or locations. Leave off to allow immediate recovery after power
              failure or server restart.
            </span>
          </span>
        </label>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3.5 transition-colors hover:border-[var(--brand-primary)]">
          <input
            type="checkbox"
            checked={shuffleQuestions}
            onChange={(e) => setShuffleQuestions(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-[var(--text-primary)]">
              Randomize question order
            </span>
            <span className="block text-xs text-[var(--text-muted)]">
              Each student receives the questions in a different order.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3.5 transition-colors hover:border-[var(--brand-primary)]">
          <input
            type="checkbox"
            checked={shuffleOptions}
            onChange={(e) => setShuffleOptions(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-[var(--text-primary)]">
              Randomize answer choices
            </span>
            <span className="block text-xs text-[var(--text-muted)]">
              Answer choices appear in a different order for each student.
            </span>
          </span>
        </label>
      </div>

      {activeCourse ? (
        <section className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Assign sections</h2>
            <span className="text-xs text-[var(--text-muted)]">
              {selectedSectionIds.length} selected
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeCourse.sections.map((sec) => {
              const checked = selectedSectionIds.includes(sec.id);
              return (
                <label
                  key={sec.id}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                    checked
                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleItem(selectedSectionIds, sec.id, setSelectedSectionIds)}
                    className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
                  />
                  <span>
                    {sec.code} ({sec.name})
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <h2 className="font-semibold text-[var(--text-primary)]">Question selection</h2>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium">
              <input
                type="radio"
                checked={selectionMode === "FIXED"}
                onChange={() => setSelectionMode("FIXED")}
                className="accent-[var(--brand-primary)]"
              />
              Fixed questions
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium">
              <input
                type="radio"
                checked={selectionMode === "RANDOM"}
                onChange={() => setSelectionMode("RANDOM")}
                className="accent-[var(--brand-primary)]"
              />
              Random draw
            </label>
          </div>
          {selectionMode === "FIXED" && activeCourse && activeCourse.questions.length > 0 ? (
            <div className="flex items-center gap-3 text-xs font-medium">
              <span className="text-[var(--text-muted)]">
                {selectedQuestionIds.length} / {activeCourse.questions.length} selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedQuestionIds(activeCourse.questions.map((q) => q.id))}
                className="text-[var(--brand-primary)] hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedQuestionIds([])}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
              >
                Clear
              </button>
            </div>
          ) : null}
        </div>

        {selectionMode === "RANDOM" ? (
          <div className="flex items-center gap-2">
            <label htmlFor="qz-rand-count" className="text-sm">
              Questions to draw:
            </label>
            <Input
              id="qz-rand-count"
              type="number"
              min={1}
              max={200}
              value={randomCount}
              onChange={(e) => setRandomCount(e.target.value)}
              className="w-24"
            />
          </div>
        ) : (
          <div className="max-h-60 space-y-1.5 overflow-y-auto">
            {activeCourse?.questions.map((q) => (
              <label
                key={q.id}
                className="flex items-start gap-2 rounded-[6px] p-1.5 text-sm hover:bg-[var(--bg-surface)]"
              >
                <input
                  type="checkbox"
                  checked={selectedQuestionIds.includes(q.id)}
                  onChange={() => toggleItem(selectedQuestionIds, q.id, setSelectedQuestionIds)}
                  className="mt-1"
                />
                <span className="flex-1 truncate">
                  {q.stem.replace(/<[^>]+>/g, "")}{" "}
                  <span className="text-xs text-[var(--text-muted)]">({q.type})</span>
                </span>
              </label>
            ))}
            {activeCourse?.questions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No questions in this course yet.</p>
            ) : null}
          </div>
        )}
      </section>

      <Button type="submit" disabled={busy}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? "Creating draft..." : "Create quiz draft"}</span>
      </Button>
    </form>
  );
}

export function QuizWorkflowActions({
  quizId,
  status,
  canSubmit,
  canPublish,
  canClose,
}: {
  quizId: string;
  status: string;
  canSubmit: boolean;
  canPublish: boolean;
  canClose: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function runAction(action: "submit" | "publish" | "close") {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/${action}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? `Could not ${action} quiz.`);
        return;
      }
      setMessage(`Quiz status updated to ${data.item.status}.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canSubmit && (status === "DRAFT" || status === "REJECTED") ? (
          <Button disabled={busy} onClick={() => void runAction("submit")}>
            Submit for approval
          </Button>
        ) : null}
        {canPublish && status === "APPROVED" ? (
          <Button disabled={busy} onClick={() => void runAction("publish")}>
            Publish quiz
          </Button>
        ) : null}
        {canPublish && status === "CLOSED" ? (
          <Button disabled={busy} onClick={() => void runAction("publish")}>
            Reopen quiz
          </Button>
        ) : null}
        {canClose && status === "PUBLISHED" ? (
          <Button variant="danger" disabled={busy} onClick={() => void runAction("close")}>
            Close quiz
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {message}
        </p>
      ) : null}
    </div>
  );
}
