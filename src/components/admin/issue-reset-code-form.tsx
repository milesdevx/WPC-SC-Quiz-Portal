"use client";

import { AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface IssuedResult {
  code: string;
  expiresAt: string;
  user: {
    fullName: string;
    studentId: string | null;
    email: string | null;
  };
}

export function IssueResetCodeForm() {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIssued(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/reset/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, expiresInMinutes: 30 }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Could not issue reset code.");
        return;
      }
      setIssued(data);
      setIdentifier("");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label
            htmlFor="issue-identifier"
            className="block text-sm font-medium text-[var(--text-primary)]"
          >
            Student ID or email
          </label>
          <Input
            id="issue-identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. WPC/2026/001"
            required
          />
        </div>
        <Button type="submit" disabled={submitting}>
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>{submitting ? "Issuing..." : "Issue reset code"}</span>
        </Button>
      </form>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {issued ? (
        <div
          role="status"
          className="rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-4 text-sm text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2 font-medium text-[var(--status-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>One-time code issued for {issued.user.fullName}</span>
          </div>
          <p className="mt-2 font-mono text-lg font-semibold tracking-widest text-[var(--text-primary)]">
            {issued.code}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Share this code directly with the user. It expires in 30 minutes and works once at
            /reset-password.
          </p>
        </div>
      ) : null}
    </div>
  );
}
