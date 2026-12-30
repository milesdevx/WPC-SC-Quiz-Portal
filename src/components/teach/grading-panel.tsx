"use client";

import { AlertCircle, CheckCircle2, Eye, EyeOff, Send, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface ManualQueueItem {
  attemptAnswerId: string;
  attemptId: string;
  studentName: string;
  questionStem: string;
  answerText: string;
  maxMarks: number;
  currentMarks: number | null;
  currentComment: string | null;
}

export function GradingPanel({
  quizId,
  manualItems,
  isReleased,
  initialShowAnswers,
}: {
  quizId: string;
  manualItems: ManualQueueItem[];
  isReleased: boolean;
  initialShowAnswers: boolean;
}) {
  const router = useRouter();
  const [hideNames, setHideNames] = useState(false);
  const [showAnswers, setShowAnswers] = useState(initialShowAnswers);
  const [marksMap, setMarksMap] = useState<Record<string, string>>({});
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function toggleShowAnswers(nextValue: boolean) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/grading`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SET_REVIEW_VISIBILITY", showAnswers: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update exam review visibility.");
        return;
      }
      setShowAnswers(nextValue);
      setMessage(
        nextValue
          ? "Students can now view the exam and correct answers after results are released."
          : "Hidden exam questions and answers from students (scores only).",
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function runAutoGrade() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/grading`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "AUTO_GRADE_ALL" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Auto-grading failed.");
        return;
      }
      setMessage(`Auto-graded ${data.gradedCount} submitted attempt(s).`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function releaseResults() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/grading`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RELEASE_RESULTS", showAnswers }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not release results.");
        return;
      }
      setMessage("Results released to students.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveManual(item: ManualQueueItem) {
    setError(null);
    setMessage(null);
    const awardedMarks = Number(marksMap[item.attemptAnswerId] ?? item.currentMarks ?? 0);
    const comment = commentMap[item.attemptAnswerId] ?? item.currentComment ?? "";
    const res = await fetch(`/api/v1/quizzes/${quizId}/grading`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MANUAL_GRADE",
        attemptAnswerId: item.attemptAnswerId,
        attemptId: item.attemptId,
        awardedMarks,
        comment,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not save grade.");
      return;
    }
    setMessage("Manual grade saved and audited.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void runAutoGrade()}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Auto-grade all objective</span>
        </Button>
        <Button
          variant="secondary"
          disabled={busy || isReleased}
          onClick={() => void releaseResults()}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>{isReleased ? "Results released" : "Release results"}</span>
        </Button>
        <Button variant="ghost" onClick={() => setHideNames((v) => !v)}>
          {hideNames ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          <span>{hideNames ? "Show student names" : "Hide names (blind grading)"}</span>
        </Button>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3.5 text-sm">
        <input
          type="checkbox"
          checked={showAnswers}
          disabled={busy}
          onChange={(e) => void toggleShowAnswers(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
        />
        <span className="space-y-0.5">
          <span className="block font-medium text-[var(--text-primary)]">
            Allow students to view exam with answers
          </span>
          <span className="block text-xs text-[var(--text-secondary)]">
            When enabled, students can review their submitted responses and correct answers after
            results are released. When disabled, students see only their score.
          </span>
        </span>
      </label>

      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
      ) : null}

      <div className="space-y-4">
        <h2 className="text-base font-semibold">Manual grading queue ({manualItems.length})</h2>
        {manualItems.length === 0 ? (
          <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-8 text-center text-sm text-[var(--text-muted)]">
            No essay or short-answer responses waiting for manual grading.
          </p>
        ) : (
          manualItems.map((item, idx) => (
            <div
              key={item.attemptAnswerId}
              className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
            >
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>{hideNames ? `Anonymous Submission #${idx + 1}` : item.studentName}</span>
                <span>Max: {item.maxMarks} marks</span>
              </div>
              <p className="text-sm font-medium">{item.questionStem.replace(/<[^>]+>/g, "")}</p>
              <div className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm whitespace-pre-wrap">
                {item.answerText || "(Blank response)"}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  max={item.maxMarks}
                  placeholder={`Marks (0-${item.maxMarks})`}
                  value={marksMap[item.attemptAnswerId] ?? item.currentMarks?.toString() ?? ""}
                  onChange={(e) =>
                    setMarksMap((prev) => ({ ...prev, [item.attemptAnswerId]: e.target.value }))
                  }
                  className="sm:w-36"
                />
                <Input
                  placeholder="Feedback comment (optional)"
                  value={commentMap[item.attemptAnswerId] ?? item.currentComment ?? ""}
                  onChange={(e) =>
                    setCommentMap((prev) => ({ ...prev, [item.attemptAnswerId]: e.target.value }))
                  }
                />
                <Button size="sm" onClick={() => void saveManual(item)}>
                  Save grade
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
