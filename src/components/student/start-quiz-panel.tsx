"use client";

import { AlertCircle, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleStart() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/attempts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode: accessCode || undefined }),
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
    <div className="space-y-4">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {!showConfirm ? (
        <Button size="lg" onClick={() => setShowConfirm(true)}>
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>{hasActiveAttempt ? "Continue attempt" : "Attempt quiz"}</span>
        </Button>
      ) : (
        <div className="max-w-md space-y-4 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-muted)] p-4">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {hasActiveAttempt ? "Resume your active attempt?" : "Start timed attempt?"}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            The server controls your exam timer. Closing the browser will not pause the clock.
          </p>
          {requiresAccessCode && !hasActiveAttempt ? (
            <div className="space-y-1.5">
              <label htmlFor="quiz-access-code" className="block text-xs font-medium">
                Access code
              </label>
              <Input
                id="quiz-access-code"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Enter code from instructor"
              />
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void handleStart()}>
              {busy ? "Starting..." : hasActiveAttempt ? "Resume now" : "Start attempt"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setShowConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
