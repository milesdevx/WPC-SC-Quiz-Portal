"use client";

import { AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ApprovalQuiz {
  id: string;
  title: string;
  status: string;
  courseCode: string;
  creatorName: string;
  durationMinutes: number;
  questionCount: number;
}

export function HeadApprovalsPanel({ quizzes }: { quizzes: ApprovalQuiz[] }) {
  const router = useRouter();
  const [comments, setComments] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(quizId: string, decision: "approve" | "reject") {
    setError(null);
    setMessage(null);
    const comment = (comments[quizId] ?? "").trim();
    if (decision === "reject" && comment.length < 3) {
      setError("Enter a rejection comment before rejecting.");
      return;
    }

    setBusyId(quizId);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/${decision}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Action failed.");
        return;
      }
      setMessage(
        decision === "approve"
          ? "Quiz approved and ready to publish."
          : "Quiz rejected and returned with your comment.",
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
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

      {quizzes.length === 0 ? (
        <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-8 text-center text-sm text-[var(--text-muted)]">
          No quizzes awaiting approval in your department.
        </p>
      ) : (
        <div className="space-y-4">
          {quizzes.map((q) => (
            <article
              key={q.id}
              className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">{q.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {q.courseCode} &middot; {q.creatorName} &middot; {q.durationMinutes} min
                    &middot; {q.questionCount} questions
                  </p>
                </div>
                <Badge tone="warning">{q.status}</Badge>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="Optional approval note, or required rejection reason"
                  value={comments[q.id] ?? ""}
                  onChange={(e) => setComments((prev) => ({ ...prev, [q.id]: e.target.value }))}
                />
                <Button disabled={busyId === q.id} onClick={() => void decide(q.id, "approve")}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Approve</span>
                </Button>
                <Button
                  variant="danger"
                  disabled={busyId === q.id}
                  onClick={() => void decide(q.id, "reject")}
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Reject</span>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
