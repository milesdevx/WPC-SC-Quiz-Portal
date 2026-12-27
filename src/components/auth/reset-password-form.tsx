"use client";

import { AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ResetPasswordForm() {
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, code, newPassword, confirmPassword }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Could not reset password.");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Your password has been updated. All previous sessions were signed out.</span>
        </div>
        <Link
          href="/login"
          className="inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="reset-identifier"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Student ID or email
        </label>
        <Input
          id="reset-identifier"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          required
          autoComplete="username"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reset-code"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          One-time reset code
        </label>
        <Input
          id="reset-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          required
          placeholder="8-character code from admin"
          className="font-mono tracking-wider uppercase"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reset-new-password"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          New password
        </label>
        <Input
          id="reset-new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          autoComplete="new-password"
        />
        <p className="text-xs text-[var(--text-muted)]">
          At least 10 characters with uppercase, lowercase, and a number.
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reset-confirm-password"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Confirm new password
        </label>
        <Input
          id="reset-confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          autoComplete="new-password"
        />
      </div>

      <Button type="submit" className="w-full" disabled={submitting}>
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? "Updating password..." : "Set new password"}</span>
      </Button>

      <p className="text-center text-sm">
        <Link
          href="/login"
          className="text-[var(--brand-primary)] hover:underline underline-offset-4"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
