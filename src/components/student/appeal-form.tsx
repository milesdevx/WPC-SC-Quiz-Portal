"use client";

import { CheckCircle2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AppealForm({ resultId }: { resultId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/v1/appeals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resultId, message }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not submit appeal.");
      return;
    }
    setDone(true);
    setOpen(false);
  }

  if (done) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-[var(--status-success)]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Appeal submitted
      </span>
    );
  }

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Request review
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2 sm:flex-row">
      <Input
        placeholder="Explain what should be reviewed"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        required
      />
      <Button size="sm" type="submit">
        Submit
      </Button>
      {error ? <span className="text-xs text-[var(--status-danger)]">{error}</span> : null}
    </form>
  );
}
