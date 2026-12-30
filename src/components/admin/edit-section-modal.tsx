"use client";

import { AlertCircle, Pencil, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function EditSectionButton({
  section,
}: {
  section: { id: string; code: string; name: string; courseLabel: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(section.code);
  const [name, setName] = useState(section.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${section.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), name: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update section.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while updating section.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCode(section.code);
          setName(section.name);
          setError(null);
          setOpen(true);
        }}
        aria-label={`Edit ${section.courseLabel} ${section.code}`}
        title={`Edit ${section.code}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--brand-primary)]"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 text-left"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`edit-section-${section.id}`}
        >
          <button
            type="button"
            aria-label="Close edit section modal"
            disabled={busy}
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={(e) => void handleSave(e)}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-5 py-3.5">
              <div>
                <h2
                  id={`edit-section-${section.id}`}
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  Edit section
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">{section.courseLabel}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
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

              <div className="space-y-1">
                <label
                  htmlFor={`es-code-${section.id}`}
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Section code <span className="text-[var(--status-danger)]">*</span>
                </label>
                <Input
                  id={`es-code-${section.id}`}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor={`es-name-${section.id}`}
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Section name <span className="text-[var(--status-danger)]">*</span>
                </label>
                <Input
                  id={`es-name-${section.id}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-5 py-3">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Saving..." : "Save changes"}</span>
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
