"use client";

import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { EditableUserRow } from "@/components/admin/edit-user-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MIN_LEN = 4;

export function ResetPasswordModal({
  user,
  onClose,
  onSuccess,
}: {
  user: EditableUserRow;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isLocked = user.lockedUntil !== null && new Date(user.lockedUntil).getTime() > Date.now();

  const handleClose = useCallback(() => {
    setNewPassword("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, handleClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < MIN_LEN) {
      setError(`New password must be at least ${MIN_LEN} characters.`);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/v1/users/${user.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword,
          mustChangePassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not reset password.");
        return;
      }
      setSuccess(
        `Password updated for ${user.fullName}. ${data.revokedSessions ?? 0} active session(s) revoked.${mustChangePassword ? " User must change it at next login." : ""}`,
      );
      setNewPassword("");
      onSuccess();
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-modal-title"
    >
      <button
        type="button"
        aria-label="Close reset password modal"
        disabled={busy}
        onClick={handleClose}
        className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="reset-password-modal-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Reset Password
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Set a new custom password and revoke active sessions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {/* Target User Info */}
          <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-3.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--text-primary)]">{user.fullName}</p>
                <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  Username:{" "}
                  <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]">
                    {user.username ?? "—"}
                  </span>
                </p>
              </div>
              {isLocked ? (
                <Badge tone="danger">Locked</Badge>
              ) : user.status === "PENDING_APPROVAL" ? (
                <Badge tone="warning">Pending</Badge>
              ) : user.status === "ACTIVE" ? (
                <Badge tone="success">Active</Badge>
              ) : (
                <Badge tone="neutral">Inactive</Badge>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-[var(--text-muted)]">Role</dt>
                <dd className="font-medium text-[var(--text-primary)]">{user.role}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">ID</dt>
                <dd className="font-mono font-medium text-[var(--text-primary)]">
                  {user.studentId ?? user.employeeId ?? "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[var(--text-muted)]">Email</dt>
                <dd className="truncate font-medium text-[var(--text-primary)]">
                  {user.email ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Program</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {user.role === "SUPERADMIN" ? "Global" : (user.division?.shortName ?? "—")}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Campus</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {user.role === "SUPERADMIN" ? "Global" : (user.campus?.name ?? "—")}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Department</dt>
                <dd className="truncate font-medium text-[var(--text-primary)]">
                  {user.department?.name ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Study Program</dt>
                <dd className="truncate font-medium text-[var(--text-primary)]">
                  {user.program?.code ?? "—"}
                </dd>
              </div>
            </dl>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {success ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3 py-2.5 text-xs text-[var(--status-success)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </div>
          ) : null}

          {!success ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="rp-new-password"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  New Password
                </label>
                <div className="relative">
                  <Input
                    id="rp-new-password"
                    type={showNew ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={MIN_LEN}
                    maxLength={128}
                    required
                    placeholder={`Minimum ${MIN_LEN} characters`}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? "Hide new password" : "Show new password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3 py-2.5 text-xs font-medium text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                <span>Require password change at next login</span>
              </label>
            </>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={busy} onClick={handleClose}>
              {success ? "Close" : "Cancel"}
            </Button>
            {!success ? (
              <Button type="submit" disabled={busy}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Resetting..." : "Reset Password"}</span>
              </Button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
