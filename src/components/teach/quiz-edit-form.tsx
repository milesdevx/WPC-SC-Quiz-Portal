"use client";

import { AlertCircle, CheckCircle2, Lock, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface QuestionOption {
  id: string;
  stem: string;
  type: string;
  difficulty: string;
}

export function QuizEditForm({
  quizId,
  initialTitle,
  initialInstructions,
  initialDurationMinutes,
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
      const payload: Record<string, unknown> = {
        title,
        instructions,
        durationMinutes: Number(durationMinutes),
        shuffleQuestions,
        shuffleOptions,
      };
      if (!locked) {
        payload.questionIds = selectedQuestionIds;
      }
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
            Status is <strong>{status}</strong>. Question versions are locked and cannot be
            modified.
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

      <div className="grid gap-4 sm:grid-cols-2">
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
          <label htmlFor="edit-qz-duration" className="block text-sm font-medium">
            Duration (minutes)
          </label>
          <Input
            id="edit-qz-duration"
            type="number"
            min={1}
            max={600}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
            required
          />
        </div>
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
      </div>

      {!locked ? (
        <div className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
          <p className="text-sm font-semibold">Select questions</p>
          <div className="max-h-60 space-y-1.5 overflow-y-auto">
            {availableQuestions.map((q) => (
              <label key={q.id} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedQuestionIds.includes(q.id)}
                  onChange={() => toggleQuestion(q.id)}
                  className="mt-1"
                />
                <span className="truncate">
                  {q.stem.replace(/<[^>]+>/g, "")}{" "}
                  <span className="text-xs text-[var(--text-muted)]">({q.type})</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <Button type="submit" disabled={busy}>
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? "Saving..." : "Save changes"}</span>
      </Button>
    </form>
  );
}
