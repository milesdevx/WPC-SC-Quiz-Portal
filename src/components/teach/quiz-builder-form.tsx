"use client";

import { AlertCircle, CheckCircle2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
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
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [allowNegativeMarking, setAllowNegativeMarking] = useState(false);
  const [allowPartialCredit, setAllowPartialCredit] = useState(false);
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
          openAt: new Date(openAt).toISOString(),
          closeAt: new Date(closeAt).toISOString(),
          durationMinutes: Number(durationMinutes),
          maxAttempts: Number(maxAttempts),
          passMarkPercent: Number(passMarkPercent),
          accessCode: accessCode || undefined,
          shuffleQuestions,
          shuffleOptions,
          allowNegativeMarking,
          allowPartialCredit,
          resultReleasePolicy,
          sectionIds: selectedSectionIds,
          questionIds: selectionMode === "FIXED" ? selectedQuestionIds : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create quiz.");
        return;
      }
      router.push(`/teach/quizzes/${data.item.id}/preview`);
      router.refresh();
    } catch {
      setError("Network error.");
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label htmlFor="qz-open" className="block text-sm font-medium">
            Open time
          </label>
          <Input
            id="qz-open"
            type="datetime-local"
            value={openAt}
            onChange={(e) => setOpenAt(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="qz-close" className="block text-sm font-medium">
            Close time
          </label>
          <Input
            id="qz-close"
            type="datetime-local"
            value={closeAt}
            onChange={(e) => setCloseAt(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="qz-duration" className="block text-sm font-medium">
            Duration (minutes)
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
          <label htmlFor="qz-attempts" className="block text-sm font-medium">
            Max attempts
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

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="qz-pass" className="block text-sm font-medium">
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
          <label htmlFor="qz-code" className="block text-sm font-medium">
            Access code (optional)
          </label>
          <Input
            id="qz-code"
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            placeholder="Min 4 chars"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="qz-release" className="block text-sm font-medium">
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

      <div className="flex flex-wrap gap-4 text-sm">
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={shuffleQuestions}
            onChange={(e) => setShuffleQuestions(e.target.checked)}
          />
          Shuffle questions
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={shuffleOptions}
            onChange={(e) => setShuffleOptions(e.target.checked)}
          />
          Shuffle options
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={allowNegativeMarking}
            onChange={(e) => setAllowNegativeMarking(e.target.checked)}
          />
          Negative marking
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={allowPartialCredit}
            onChange={(e) => setAllowPartialCredit(e.target.checked)}
          />
          Partial credit
        </label>
      </div>

      {activeCourse ? (
        <div className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
          <p className="text-sm font-semibold">Assign sections</p>
          <div className="flex flex-wrap gap-3">
            {activeCourse.sections.map((sec) => (
              <label key={sec.id} className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedSectionIds.includes(sec.id)}
                  onChange={() => toggleItem(selectedSectionIds, sec.id, setSelectedSectionIds)}
                />
                {sec.code} ({sec.name})
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="font-semibold">Question selection:</span>
          <label className="inline-flex items-center gap-2">
            <input
              type="radio"
              checked={selectionMode === "FIXED"}
              onChange={() => setSelectionMode("FIXED")}
            />
            Fixed questions
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="radio"
              checked={selectionMode === "RANDOM"}
              onChange={() => setSelectionMode("RANDOM")}
            />
            Random draw
          </label>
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
                  <span className="text-xs text-[var(--text-muted)]">
                    ({q.type}, {q.difficulty})
                  </span>
                </span>
              </label>
            ))}
            {activeCourse?.questions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No questions in this course yet.</p>
            ) : null}
          </div>
        )}
      </div>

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
