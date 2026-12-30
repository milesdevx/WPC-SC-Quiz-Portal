"use client";

import { AlertCircle, Clock, Eye, EyeOff, KeyRound, Play, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function StartQuizPanel({
  quizId,
  requiresAccessCode,
  hasActiveAttempt,
}: {
  quizId: string;
  requiresAccessCode: boolean;
  hasActiveAttempt: boolean;
}) {
  const router = useRouter();
  const [showConfirm, setShowConfirm] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!showConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setError(null);
        setShowConfirm(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, showConfirm]);

  async function handleStart(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/attempts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode: accessCode.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Unable to start quiz.");
        return;
      }
      router.push(`/student/attempts/${data.attemptId}`);
      router.refresh();
    } catch {
      setError("Network error. Check your connection to the college LAN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-secondary)]">
          {hasActiveAttempt
            ? "You have an active attempt in progress. Resume before the timer expires."
            : requiresAccessCode
              ? "You will need the access code from your instructor to begin."
              : "Ready when you are. The timer begins as soon as you confirm."}
        </p>
        <Button size="lg" onClick={() => setShowConfirm(true)}>
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>{hasActiveAttempt ? "Continue Attempt" : "Start Quiz"}</span>
        </Button>
      </div>

      {showConfirm ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="start-attempt-title"
        >
          <button
            type="button"
            aria-label="Close dialog backdrop"
            disabled={busy}
            onClick={() => {
              setError(null);
              setShowConfirm(false);
            }}
            className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={(e) => void handleStart(e)}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
          >
            {/* Header */}
            <div className="relative bg-[var(--brand-primary-soft)]/70 px-6 pt-6 pb-5 text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setShowConfirm(false);
                }}
                aria-label="Close dialog"
                className="absolute top-3.5 right-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white shadow-sm ring-4 ring-[var(--bg-surface)]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2
                id="start-attempt-title"
                className="mt-3.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]"
              >
                {hasActiveAttempt ? "Resume your active attempt?" : "Start timed attempt?"}
              </h2>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
                The server controls your exam timer. Closing the browser will not pause the clock.
              </p>
            </div>

            {/* Body */}
            <div className="space-y-4 px-6 py-5">
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              {requiresAccessCode && !hasActiveAttempt ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="quiz-access-code"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <KeyRound
                      className="h-3.5 w-3.5 text-[var(--brand-primary)]"
                      aria-hidden="true"
                    />
                    <span>Exam access code</span>
                  </label>
                  <div className="relative">
                    <Input
                      id="quiz-access-code"
                      type={showCode ? "text" : "password"}
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Enter code from instructor"
                      autoFocus
                      required
                      className="h-11 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode((v) => !v)}
                      aria-label={showCode ? "Hide access code" : "Show access code"}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showCode ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setShowConfirm(false);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {busy ? "Starting..." : hasActiveAttempt ? "Resume now" : "Start attempt"}
                  </span>
                </Button>
              </div>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
