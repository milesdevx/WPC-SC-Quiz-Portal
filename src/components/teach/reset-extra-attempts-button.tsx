"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ResetExtraAttemptsButton({
  quizId,
  baseAttempts,
}: {
  quizId: string;
  baseAttempts: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleReset() {
    if (
      !window.confirm(
        `Remove all extra attempts so every student has only ${baseAttempts} attempt(s)?`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/accommodations`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleReset()}
      className="ml-2 text-xs font-medium text-[var(--status-danger)] hover:underline disabled:opacity-50"
    >
      {busy ? "Resetting..." : `Reset to ${baseAttempts}`}
    </button>
  );
}
