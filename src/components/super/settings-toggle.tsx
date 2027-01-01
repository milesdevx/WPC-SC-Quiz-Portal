"use client";

import { AlertCircle, CheckCircle2, Loader2, UserPlus, UserX } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SelfRegistrationToggle({
  initialEnabled,
  onChange,
}: {
  initialEnabled: boolean;
  onChange?: (enabled: boolean) => void;
}) {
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
      const nextEnabled = Boolean(data.selfRegistrationEnabled);
      setEnabled(nextEnabled);
      onChange?.(nextEnabled);
      setMessage(
        nextEnabled
          ? "Student Self-Registration is now enabled. New accounts still require admin approval."
          : "Student Self-Registration is now disabled. Only authorized administrators can create student accounts.",
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "flex flex-col gap-5 rounded-[12px] border p-5 transition-colors sm:flex-row sm:items-center sm:justify-between",
          enabled
            ? "border-[var(--status-success)]/35 bg-[var(--status-success-bg)]/45"
            : "border-[var(--border-subtle)] bg-[var(--bg-muted)]/55",
        )}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]",
              enabled
                ? "bg-[var(--status-success)]/15 text-[var(--status-success)]"
                : "bg-[var(--bg-surface)] text-[var(--text-muted)] shadow-xs",
            )}
          >
            {enabled ? (
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            ) : (
              <UserX className="h-5 w-5" aria-hidden="true" />
            )}
          </div>

          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Student Self-Registration
              </p>
              <Badge tone={enabled ? "success" : "neutral"}>
                {enabled ? "Enabled" : "Disabled"}
              </Badge>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
              {enabled
                ? "Students can submit registration requests publicly for authorized programs. New accounts remain pending until approved by an administrator."
                : "When disabled, the public registration page is closed, and only authorized administrators can create student accounts."}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle student self-registration"
            disabled={saving}
            onClick={handleToggle}
            className={cn(
              "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
              enabled
                ? "border-[var(--status-success)] bg-[var(--status-success)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)]",
            )}
          >
            <span
              className={cn(
                "inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
                enabled ? "translate-x-6" : "translate-x-1",
              )}
            />
          </button>

          <Button
            variant={enabled ? "danger" : "primary"}
            onClick={handleToggle}
            disabled={saving}
            className="min-w-[168px]"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Saving...</span>
              </>
            ) : enabled ? (
              "Turn off registration"
            ) : (
              "Turn on registration"
            )}
          </Button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3.5 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3.5 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}
    </div>
  );
}
