"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function SelfRegistrationToggle({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function handleToggle() {
    setSaving(true);
    setError(null);
    setMessage(null);
    const next = !enabled;

    try {
      const response = await fetch("/api/v1/super/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selfRegistrationEnabled: next }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Could not update setting.");
        return;
      }
      setEnabled(Boolean(data.selfRegistrationEnabled));
      setMessage(
        data.selfRegistrationEnabled
          ? "Student self-registration is now enabled. New accounts still require admin approval."
          : "Student self-registration is now disabled.",
      );
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
        <div className="max-w-lg">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Student self-registration
          </p>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            When off, the public registration page is closed and only administrators can create
            accounts.
          </p>
        </div>
        <Button variant={enabled ? "danger" : "primary"} onClick={handleToggle} disabled={saving}>
          {saving ? "Saving..." : enabled ? "Turn off registration" : "Turn on registration"}
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}
    </div>
  );
}
