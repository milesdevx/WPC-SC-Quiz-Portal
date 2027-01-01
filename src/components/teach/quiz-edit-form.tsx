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
  Settings,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { QuizQuestionSelector } from "@/components/teach/quiz-question-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dedupeQuestionIds, type SelectableQuizGroup } from "@/lib/quiz-question-groups";

const QUESTIONS_PER_PAGE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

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
  initialQuestionsPerPage = 1,
  initialHasAccessCode,
  initialLockSingleSession,
  initialSuspiciousMonitoringEnabled = true,
  initialOpenAt,
  initialCloseAt,
  initialShuffleQuestions,
  initialShuffleOptions,
  initialSelectedQuestionIds,
  quizQuestionGroups,
  locked,
  status,
}: {
  quizId: string;
  initialTitle: string;
  initialInstructions: string;
  initialDurationMinutes: number;
  initialMaxAttempts: number;
  initialQuestionsPerPage?: number;
  initialHasAccessCode: boolean;
  initialLockSingleSession: boolean;
  initialSuspiciousMonitoringEnabled?: boolean;
  initialOpenAt?: string;
  initialCloseAt?: string;
  initialShuffleQuestions: boolean;
  initialShuffleOptions: boolean;
  initialSelectedQuestionIds: string[];
  quizQuestionGroups: SelectableQuizGroup[];
  locked: boolean;
  status: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [durationMinutes, setDurationMinutes] = useState(String(initialDurationMinutes));
  const [maxAttempts, setMaxAttempts] = useState(String(initialMaxAttempts));
  const [questionsPerPage, setQuestionsPerPage] = useState(String(initialQuestionsPerPage));
  const [hasAccessCode, setHasAccessCode] = useState(initialHasAccessCode);
  const [passwordRequired, setPasswordRequired] = useState(initialHasAccessCode);
  const [lockSingleSession, setLockSingleSession] = useState(initialLockSingleSession);
  const [suspiciousMonitoringEnabled, setSuspiciousMonitoringEnabled] = useState(
    initialSuspiciousMonitoringEnabled,
  );
  const [accessCode, setAccessCode] = useState("");
  const [removeAccessCode, setRemoveAccessCode] = useState(false);
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [openAt, setOpenAt] = useState(() => toLocalDateTimeInput(initialOpenAt));
  const [closeAt, setCloseAt] = useState(() => toLocalDateTimeInput(initialCloseAt));
  const openAtRef = useRef<HTMLInputElement>(null);
  const closeAtRef = useRef<HTMLInputElement>(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(initialShuffleQuestions);
  const [shuffleOptions, setShuffleOptions] = useState(initialShuffleOptions);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>(() =>
    dedupeQuestionIds(initialSelectedQuestionIds),
  );
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      const clearingPassword = removeAccessCode || !passwordRequired;

      if (!clearingPassword && trimmedCode.length > 0 && trimmedCode.length < 4) {
        setError("Exam password must be at least 4 characters.");
        setBusy(false);
        return;
      }
      if (!clearingPassword && !hasAccessCode && trimmedCode.length < 4) {
        setError("Enter a password (min 4 characters) to enable Password Required.");
        setBusy(false);
        return;
      }

      const accessCodePatch = clearingPassword
        ? { accessCode: "" }
        : trimmedCode.length >= 4
          ? { accessCode: trimmedCode }
          : {};

      const payload: Record<string, unknown> = locked
        ? {
            durationMinutes: Number(durationMinutes),
            maxAttempts: Number(maxAttempts),
            questionsPerPage: Number(questionsPerPage),
            lockSingleSession,
            suspiciousMonitoringEnabled,
            ...(openAt ? { openAt: new Date(openAt).toISOString() } : {}),
            ...(closeAt ? { closeAt: new Date(closeAt).toISOString() } : {}),
            ...accessCodePatch,
          }
        : {
            title,
            instructions,
            durationMinutes: Number(durationMinutes),
            maxAttempts: Number(maxAttempts),
            questionsPerPage: Number(questionsPerPage),
            lockSingleSession,
            suspiciousMonitoringEnabled,
            ...(openAt ? { openAt: new Date(openAt).toISOString() } : {}),
            ...(closeAt ? { closeAt: new Date(closeAt).toISOString() } : {}),
            shuffleQuestions,
            shuffleOptions,
            questionIds: dedupeQuestionIds(selectedQuestionIds),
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

      const nextHasCode = Boolean(data?.item?.hasAccessCode);
      setHasAccessCode(nextHasCode);
      setPasswordRequired(nextHasCode);
      setRemoveAccessCode(false);
      setAccessCode("");
      if (typeof data?.item?.questionsPerPage === "number") {
        setQuestionsPerPage(String(data.item.questionsPerPage));
      }
      setMessage(
        "Quiz settings saved successfully. Your quiz status and existing student attempts were not altered.",
      );
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {locked ? (
        <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3.5 text-sm text-[var(--text-secondary)]">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]"
            aria-hidden="true"
          />
          <span>
            Status is <strong>{status}</strong>. Question content is locked, but you can update{" "}
            <strong>Examination Settings</strong>, <strong>Schedule</strong>,{" "}
            <strong>Access Security</strong>, and <strong>Session Security</strong> directly without
            requiring another approval.
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[10px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3.5 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[10px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3.5 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      {/* Section 1: Examination Settings */}
      <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          <Settings className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Examination Settings
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Operational settings editable directly without re-approval.
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                className="w-24"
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
                className="w-20"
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

          <div className="space-y-1.5">
            <label htmlFor="edit-qz-per-page" className="block text-sm font-medium">
              Questions per page
            </label>
            <select
              id="edit-qz-per-page"
              value={questionsPerPage}
              onChange={(e) => setQuestionsPerPage(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              {QUESTIONS_PER_PAGE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "question per page" : "questions per page"}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[var(--text-muted)]">
              Applies to new attempts. Active attempts keep their original layout.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Schedule */}
      <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          <Calendar className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Schedule</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Control when students can start this examination.
            </p>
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
      </section>

      {/* Section 3: Access Security */}
      <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Access Security</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Require an exam password (access code) when students start a new attempt.
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              removeAccessCode || !passwordRequired
                ? "bg-[var(--bg-muted)] text-[var(--text-muted)]"
                : hasAccessCode
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                  : "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
            }`}
          >
            {removeAccessCode || !passwordRequired
              ? hasAccessCode
                ? "Password will be removed on save"
                : "No password"
              : hasAccessCode
                ? "Password required"
                : "Enter new password below"}
          </span>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={passwordRequired && !removeAccessCode}
            onChange={(e) => {
              const checked = e.target.checked;
              setPasswordRequired(checked);
              setRemoveAccessCode(!checked && hasAccessCode);
              if (!checked) setAccessCode("");
            }}
            className="h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span>Password required</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Input
              id="edit-qz-access-code"
              type={showAccessCode ? "text" : "password"}
              minLength={4}
              maxLength={32}
              disabled={!passwordRequired || removeAccessCode}
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder={
                hasAccessCode
                  ? "Leave empty to keep current password (min 4 chars to change)"
                  : "Enter exam password (min 4 chars)"
              }
              aria-label="Exam password"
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
            <Button
              type="button"
              variant={removeAccessCode ? "secondary" : "danger"}
              size="sm"
              onClick={() => {
                const next = !removeAccessCode;
                setRemoveAccessCode(next);
                setPasswordRequired(!next);
                if (next) setAccessCode("");
              }}
              className="h-10 shrink-0"
            >
              {removeAccessCode ? "Undo remove" : "Remove password"}
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Stored securely using Argon2id password hashing. Existing passwords are never displayed.
        </p>
      </section>

      {/* Section 4: Session Security */}
      <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Session Security</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Control concurrent connections during an active examination attempt.
            </p>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4 transition-colors hover:border-[var(--brand-primary)]">
          <input
            type="checkbox"
            checked={lockSingleSession}
            onChange={(e) => setLockSingleSession(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span className="min-w-0 space-y-1.5">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">
              Block Concurrent Sessions
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              <strong>OFF — Allow Recovery:</strong> Students can log in again and resume an
              unfinished attempt after a power failure or server restart. Saved answers and the
              original deadline are preserved.
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              <strong>ON — Block Concurrent Connections:</strong> Only one live session is permitted
              for an attempt. Other simultaneous sessions are blocked. Stale session leases expire
              safely after 90 seconds so students are never permanently locked out.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4 transition-colors hover:border-[var(--brand-primary)]">
          <input
            type="checkbox"
            checked={suspiciousMonitoringEnabled}
            onChange={(e) => setSuspiciousMonitoringEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
          />
          <span className="min-w-0 space-y-1.5">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">
              Suspicious Activity Monitoring{" "}
              <span className="ml-1 rounded-full bg-[var(--brand-primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-primary)]">
                {suspiciousMonitoringEnabled ? "ON" : "OFF"}
              </span>
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              <strong>ON — Enable Monitoring:</strong> Records supported browser-level events (tab
              switching, leaving the exam page, copy/paste attempts) with server timestamps and
              shows reminders to students.
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              <strong>OFF — Disable Monitoring:</strong> Stops recording optional suspicious
              activity events and suppresses warnings for this quiz. Historical records are
              preserved, and session security, autosave, and deadline enforcement remain active.
            </span>
          </span>
        </label>
      </section>

      {/* Editable Quiz Content (Draft / Rejected only) */}
      {!locked ? (
        <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="border-b border-[var(--border-subtle)] pb-3 text-sm font-semibold text-[var(--text-primary)]">
            Quiz Content (Protected after submission)
          </h2>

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

          <QuizQuestionSelector
            groups={quizQuestionGroups}
            selectedQuestionIds={selectedQuestionIds}
            onChangeSelected={(ids) => setSelectedQuestionIds(dedupeQuestionIds(ids))}
          />
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" size="lg" disabled={busy}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Saving..." : "Save Changes"}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={() => router.push(`/teach/quizzes/${quizId}/preview`)}
        >
          Back to Preview
        </Button>
      </div>
    </form>
  );
}
