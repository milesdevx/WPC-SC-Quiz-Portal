"use client";

import { AlertCircle, CheckCircle2, User as UserIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { resolveCompanionName } from "@/lib/i18n/exam-messages";

export function GenderSettingForm({
  initialGender,
  role,
}: {
  initialGender: string | null;
  role: string;
}) {
  const router = useRouter();
  const [gender, setGender] = useState(initialGender ?? "");
  const [savedGender, setSavedGender] = useState(initialGender ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const isDirty = gender !== savedGender;
  const companionPreview = resolveCompanionName(gender || null);
  const showsCompanionNote =
    role === "INSTRUCTOR" || role === "DEPT_HEAD" || role === "ADMIN" || role === "SUPERADMIN";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender: gender || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update gender preference.");
        return;
      }
      const next = data?.profile?.gender ?? "";
      setGender(next);
      setSavedGender(next);
      setMessage("Profile gender saved.");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs"
    >
      <div className="mb-4 flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
          <UserIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Profile gender</h2>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Optional profile setting.
            {showsCompanionNote
              ? " For quizzes you create, your registered gender automatically selects the exam companion name."
              : ""}
          </p>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="w-full max-w-xs space-y-1.5">
          <label
            htmlFor="profile-gender"
            className="text-xs font-medium text-[var(--text-primary)]"
          >
            Gender
          </label>
          <select
            id="profile-gender"
            value={gender}
            onChange={(e) => {
              setGender(e.target.value);
              setMessage(null);
            }}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">Unspecified</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>
        </div>

        <Button type="submit" disabled={busy || !isDirty}>
          {busy ? "Saving…" : "Save gender"}
        </Button>
      </div>

      {showsCompanionNote ? (
        <p className="mt-3 text-xs text-[var(--text-secondary)]">
          Exam companion name for your quizzes:{" "}
          <span className="font-semibold text-[var(--text-primary)]">{companionPreview}</span>
          <span className="text-[var(--text-muted)]">
            {" "}
            (Male → ፈታኝ, Female → ፈቷኛ, Unspecified → WPTC AI)
          </span>
        </p>
      ) : null}
    </form>
  );
}
