"use client";

import { AlertCircle, Pencil, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function ModalShell({
  title,
  id,
  busy,
  error,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  id: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 text-left"
      role="dialog"
      aria-modal="true"
      aria-labelledby={id}
    >
      <button
        type="button"
        aria-label="Close modal"
        disabled={busy}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
      />
      <form
        onSubmit={onSubmit}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-5 py-3.5">
          <h2 id={id} className="text-base font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}
          {children}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-5 py-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? "Saving..." : "Save changes"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}

export function EditDepartmentButton({
  department,
}: {
  department: { id: string; name: string; colorHex: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(department.name);
  const [colorHex, setColorHex] = useState(department.colorHex);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/departments/${department.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), colorHex }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update department.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while updating department.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setName(department.name);
          setColorHex(department.colorHex);
          setError(null);
          setOpen(true);
        }}
        aria-label={`Edit ${department.name}`}
        title={`Edit ${department.name}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--brand-primary)]"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <ModalShell
          title="Edit department"
          id={`edit-dept-${department.id}`}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onSubmit={(e) => void handleSave(e)}
        >
          <div className="space-y-1">
            <label
              htmlFor={`ed-name-${department.id}`}
              className="text-xs font-medium text-[var(--text-primary)]"
            >
              Department name <span className="text-[var(--status-danger)]">*</span>
            </label>
            <Input
              id={`ed-name-${department.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor={`ed-color-${department.id}`}
              className="text-xs font-medium text-[var(--text-primary)]"
            >
              Badge color
            </label>
            <input
              id={`ed-color-${department.id}`}
              type="color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              className="h-10 w-20 cursor-pointer rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1"
            />
          </div>
        </ModalShell>
      ) : null}
    </>
  );
}

export function EditProgramButton({
  program,
}: {
  program: { id: string; code: string; name: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(program.code);
  const [name, setName] = useState(program.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/programs/${program.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), name: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update study program.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while updating study program.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCode(program.code);
          setName(program.name);
          setError(null);
          setOpen(true);
        }}
        aria-label={`Edit ${program.name}`}
        title={`Edit ${program.name}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--brand-primary)]"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <ModalShell
          title="Edit study program"
          id={`edit-prog-${program.id}`}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onSubmit={(e) => void handleSave(e)}
        >
          <div className="space-y-1">
            <label
              htmlFor={`ep-code-${program.id}`}
              className="text-xs font-medium text-[var(--text-primary)]"
            >
              Code <span className="text-[var(--status-danger)]">*</span>
            </label>
            <Input
              id={`ep-code-${program.id}`}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor={`ep-name-${program.id}`}
              className="text-xs font-medium text-[var(--text-primary)]"
            >
              Study program name <span className="text-[var(--status-danger)]">*</span>
            </label>
            <Input
              id={`ep-name-${program.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
        </ModalShell>
      ) : null}
    </>
  );
}

export function EditTermButton({
  term,
}: {
  term: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(term.code);
  const [name, setName] = useState(term.name);
  const [startDate, setStartDate] = useState(term.startDate.slice(0, 10));
  const [endDate, setEndDate] = useState(term.endDate.slice(0, 10));
  const [isCurrent, setIsCurrent] = useState(term.isCurrent);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (new Date(endDate) <= new Date(startDate)) {
      setError("End date must be after start date.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/terms/${term.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          startDate,
          endDate,
          isCurrent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update term.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while updating term.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCode(term.code);
          setName(term.name);
          setStartDate(term.startDate.slice(0, 10));
          setEndDate(term.endDate.slice(0, 10));
          setIsCurrent(term.isCurrent);
          setError(null);
          setOpen(true);
        }}
        aria-label={`Edit ${term.name}`}
        title={`Edit ${term.name}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--brand-primary)]"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <ModalShell
          title="Edit term"
          id={`edit-term-${term.id}`}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onSubmit={(e) => void handleSave(e)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`et-code-${term.id}`}
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Code <span className="text-[var(--status-danger)]">*</span>
              </label>
              <Input
                id={`et-code-${term.id}`}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`et-name-${term.id}`}
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Name <span className="text-[var(--status-danger)]">*</span>
              </label>
              <Input
                id={`et-name-${term.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`et-start-${term.id}`}
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Start date <span className="text-[var(--status-danger)]">*</span>
              </label>
              <Input
                id={`et-start-${term.id}`}
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="dark:[color-scheme:dark]"
                required
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`et-end-${term.id}`}
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                End date <span className="text-[var(--status-danger)]">*</span>
              </label>
              <Input
                id={`et-end-${term.id}`}
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="dark:[color-scheme:dark]"
                required
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={isCurrent}
              onChange={(e) => setIsCurrent(e.target.checked)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
            <span>Set as current active term</span>
          </label>
        </ModalShell>
      ) : null}
    </>
  );
}
