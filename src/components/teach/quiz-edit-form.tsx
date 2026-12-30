"use client";

import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface QuestionOption {
  id: string;
  stem: string;
  type: string;
  difficulty: string;
}

function toLocalDateTimeInput(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function QuizEditForm({
  quizId,
  initialTitle,
  initialInstructions,
  initialDurationMinutes,
  initialMaxAttempts,
  initialHasAccessCode,
  initialLockSingleSession,
  initialOpenAt,
  initialCloseAt,
  initialShuffleQuestions,
  initialShuffleOptions,
  initialSelectedQuestionIds,
  availableQuestions,
  locked,
  status,
}: {
  quizId: string;
  initialTitle: string;
  initialInstructions: string;
  initialDurationMinutes: number;
  initialMaxAttempts: number;
  initialHasAccessCode: boolean;
  initialLockSingleSession: boolean;
  initialOpenAt?: string;
  initialCloseAt?: string;
  initialShuffleQuestions: boolean;
  initialShuffleOptions: boolean;
  initialSelectedQuestionIds: string[];
  availableQuestions: QuestionOption[];
  locked: boolean;
  status: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [durationMinutes, setDurationMinutes] = useState(String(initialDurationMinutes));
  const [maxAttempts, setMaxAttempts] = useState(String(initialMaxAttempts));
  const [hasAccessCode, setHasAccessCode] = useState(initialHasAccessCode);
  const [lockSingleSession, setLockSingleSession] = useState(initialLockSingleSession);
  const [accessCode, setAccessCode] = useState("");
  const [removeAccessCode, setRemoveAccessCode] = useState(false);
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [openAt, setOpenAt] = useState(() => toLocalDateTimeInput(initialOpenAt));
  const [closeAt, setCloseAt] = useState(() => toLocalDateTimeInput(initialCloseAt));
  const openAtRef = useRef<HTMLInputElement>(null);
  const closeAtRef = useRef<HTMLInputElement>(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(initialShuffleQuestions);
  const [shuffleOptions, setShuffleOptions] = useState(initialShuffleOptions);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>(
    initialSelectedQuestionIds,
  );
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleQuestion(id: string) {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (openAt && closeAt && new Date(closeAt) <= new Date(openAt)) {
        setError("Closing time must be after opening time.");
        setBusy(false);
        return;
      }
      const trimmedCode = accessCode.trim();
      if (!removeAccessCode && trimmedCode.length > 0 && trimmedCode.length < 4) {
        setError("Exam password must be at least 4 characters.");
        setBusy(false);
        return;
      }
      const accessCodePatch = removeAccessCode
        ? { accessCode: "" }
        : trimmedCode.length >= 4
          ? { accessCode: trimmedCode }
          : {};
      const payload: Record<string, unknown> = locked
        ? {
            durationMinutes: Number(durationMinutes),
            maxAttempts: Number(maxAttempts),
            lockSingleSession,
            ...(openAt ? { openAt: new Date(openAt).toISOString() } : {}),
            ...(closeAt ? { closeAt: new Date(closeAt).toISOString() } : {}),
            ...accessCodePatch,
          }
        : {
            title,
            instructions,
            durationMinutes: Number(durationMinutes),
            maxAttempts: Number(maxAttempts),
            lockSingleSession,
            ...(openAt ? { openAt: new Date(openAt).toISOString() } : {}),
            ...(closeAt ? { closeAt: new Date(closeAt).toISOString() } : {}),
            shuffleQuestions,
            shuffleOptions,
            questionIds: selectedQuestionIds,
            ...accessCodePatch,
          };
      const res = await fetch(`/api/v1/quizzes/${quizId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not save quiz changes.");
        return;
      }
      if (removeAccessCode) setHasAccessCode(false);
      else if (trimmedCode.length >= 4) setHasAccessCode(true);
      setMessage("Quiz changes saved.");
      router.push(`/teach/quizzes/${quizId}/preview`);
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {locked ? (
        <div className="flex items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3 text-sm text-[var(--text-secondary)]">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Status is <strong>{status}</strong>. Questions and quiz settings are locked, but you can
            still update <strong>Duration (minutes)</strong>, <strong>Attempts allowed</strong>,{" "}
            <strong>Exam password</strong>, <strong>Opening time</strong>, and{" "}
            <strong>Closing time</strong>.
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      <div className={locked ? "space-y-4" : "grid gap-4 sm:grid-cols-2"}>
        {!locked ? (
          <div className="space-y-1.5">
            <label htmlFor="edit-qz-title" className="block text-sm font-medium">
              Quiz title
            </label>
            <Input
              id="edit-qz-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label htmlFor="edit-qz-duration" className="block text-sm font-medium">
            Duration (minutes)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="edit-qz-duration"
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              required
              className="w-28"
            />
            {[5, 10, 15].map((add) => (
              <Button
                key={add}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setDurationMinutes(String(Math.min(600, Number(durationMinutes || "0") + add)))
                }
              >
                +{add}m
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="edit-qz-attempts" className="block text-sm font-medium">
            Attempts allowed
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="edit-qz-attempts"
              type="number"
              min={1}
              max={10}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(e.target.value)}
              required
              className="w-24"
            />
            {[1, 2].map((add) => (
              <Button
                key={add}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setMaxAttempts(String(Math.min(10, Number(maxAttempts || "0") + add)))
                }
              >
                +{add}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="edit-qz-open" className="block text-sm font-medium">
            Opening time
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={openAtRef}
              id="edit-qz-open"
              type="datetime-local"
              min="2020-01-01T00:00"
              max="2099-12-31T23:59"
              value={openAt}
              onChange={(e) => setOpenAt(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open opening time picker"
              onClick={() => openAtRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="edit-qz-close" className="block text-sm font-medium">
            Closing time
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={closeAtRef}
              id="edit-qz-close"
              type="datetime-local"
              min="2020-01-01T00:00"
              max="2099-12-31T23:59"
              value={closeAt}
              onChange={(e) => setCloseAt(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open closing time picker"
              onClick={() => closeAtRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            <label htmlFor="edit-qz-access-code" className="text-sm font-semibold">
              Exam password (access code)
            </label>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              hasAccessCode && !removeAccessCode
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "bg-[var(--bg-surface)] text-[var(--text-muted)]"
            }`}
          >
            {removeAccessCode
              ? "Will be removed on save"
              : hasAccessCode
                ? "Password required"
                : "No password"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Input
              id="edit-qz-access-code"
              type={showAccessCode ? "text" : "password"}
              minLength={4}
              maxLength={32}
              disabled={removeAccessCode}
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder={
                hasAccessCode
                  ? "Enter new password to change (min 4 chars)"
                  : "Leave blank for no password (min 4 chars)"
              }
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

          {hasAccessCode ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--status-danger)]">
              <input
                type="checkbox"
                checked={removeAccessCode}
                onChange={(e) => {
                  setRemoveAccessCode(e.target.checked);
                  if (e.target.checked) setAccessCode("");
                }}
                className="h-3.5 w-3.5 accent-[var(--status-danger)]"
              />
              <span>Remove password</span>
            </label>
          ) : null}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Stored securely as a hash. Leave empty to keep the current password unchanged.
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 transition-colors hover:border-[var(--brand-primary)]">
        <input
          type="checkbox"
          checked={lockSingleSession}
          onChange={(e) => setLockSingleSession(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-[var(--text-primary)]">
            Lock attempt to one session / device
          </span>
          <span className="block text-xs text-[var(--text-secondary)]">
            Prevents students from opening or resuming the same active quiz attempt from another
            browser or device. Use <strong>Unlock session</strong> in Live Monitor if a student
            needs to switch computers.
          </span>
        </span>
      </label>

      {!locked ? (
        <>
          <div className="space-y-1.5">
            <label htmlFor="edit-qz-instructions" className="block text-sm font-medium">
              Instructions
            </label>
            <textarea
              id="edit-qz-instructions"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
            />
          </div>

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
        </>
      ) : null}

      {!locked ? (
        <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Select questions ({selectedQuestionIds.length} of {availableQuestions.length})
            </p>
            <div className="flex items-center gap-3 text-xs font-medium">
              <button
                type="button"
                onClick={() => setSelectedQuestionIds(availableQuestions.map((q) => q.id))}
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
          </div>
          <div className="max-h-60 space-y-1 overflow-y-auto rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
            {availableQuestions.map((q) => (
              <label
                key={q.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-[6px] px-2 py-1.5 text-sm hover:bg-[var(--bg-muted)]"
              >
                <input
                  type="checkbox"
                  checked={selectedQuestionIds.includes(q.id)}
                  onChange={() => toggleQuestion(q.id)}
                  className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                />
                <span className="min-w-0 truncate text-[var(--text-primary)]">
                  {q.stem.replace(/<[^>]+>/g, "")}{" "}
                  <span className="text-xs text-[var(--text-muted)]">({q.type})</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Saving..." : "Save changes"}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push(`/teach/quizzes/${quizId}/preview`)}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
