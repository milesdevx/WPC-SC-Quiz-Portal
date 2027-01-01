"use client";

import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SettingsProgramItem } from "@/lib/auth/settings";
import { cn } from "@/lib/utils";

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function RegistrationProgramsSettings({
  initialPrograms,
  initialSelectedIds,
  selfRegistrationEnabled,
}: {
  initialPrograms: SettingsProgramItem[];
  initialSelectedIds: string[];
  selfRegistrationEnabled: boolean;
}) {
  const activeIdSet = useMemo(() => new Set(initialPrograms.map((p) => p.id)), [initialPrograms]);
  const initialCleanIds = useMemo(
    () => initialSelectedIds.filter((id) => activeIdSet.has(id)),
    [initialSelectedIds, activeIdSet],
  );

  const [savedIds, setSavedIds] = useState<string[]>(initialCleanIds);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(initialCleanIds));
  const [search, setSearch] = useState("");
  const [campusFilter, setCampusFilter] = useState<string>("ALL");
  const [structureFilter, setStructureFilter] = useState<string>("ALL");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const isDirty = !setsEqual(selectedIds, savedSet);

  const campuses = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of initialPrograms) {
      if (p.campusId && p.campusName) {
        map.set(p.campusId, p.campusName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [initialPrograms]);

  const structures = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of initialPrograms) {
      if (p.divisionCode && p.divisionName) {
        map.set(p.divisionCode, p.divisionName);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [initialPrograms]);

  const filteredPrograms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialPrograms.filter((program) => {
      if (campusFilter !== "ALL" && program.campusId !== campusFilter) return false;
      if (structureFilter !== "ALL" && program.divisionCode !== structureFilter) return false;
      if (!q) return true;
      return (
        program.name.toLowerCase().includes(q) ||
        program.departmentName.toLowerCase().includes(q) ||
        (program.campusName ?? "").toLowerCase().includes(q) ||
        (program.divisionName ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialPrograms, search, campusFilter, structureFilter]);

  function toggleProgram(id: string) {
    setError(null);
    setMessage(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleSelectVisible() {
    setError(null);
    setMessage(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const program of filteredPrograms) {
        next.add(program.id);
      }
      return next;
    });
  }

  function handleClearVisible() {
    setError(null);
    setMessage(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const program of filteredPrograms) {
        next.delete(program.id);
      }
      return next;
    });
  }

  function handleReset() {
    setError(null);
    setMessage(null);
    setSelectedIds(new Set(savedIds));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/v1/super/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allowedProgramIds: Array.from(selectedIds),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Could not save program settings.");
        return;
      }
      const nextSaved = Array.isArray(data.allowedProgramIds)
        ? data.allowedProgramIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      setSavedIds(nextSaved);
      setSelectedIds(new Set(nextSaved));
      setMessage(
        nextSaved.length === 0
          ? "Program settings saved. No programs are currently enabled for public registration."
          : `Program settings saved. ${nextSaved.length} ${nextSaved.length === 1 ? "program is" : "programs are"} enabled for student registration.`,
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 p-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Program</h3>
              <Badge tone={savedIds.length > 0 ? "success" : "neutral"}>
                {savedIds.length > 0 ? `${savedIds.length} enabled` : "None enabled"}
              </Badge>
              {isDirty ? <Badge tone="warning">Unsaved changes</Badge> : null}
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Manage which academic programs are available for student registration.
            </p>
          </div>
        </div>

        {initialPrograms.length > 0 ? (
          <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || filteredPrograms.length === 0}
              onClick={handleSelectVisible}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || filteredPrograms.length === 0}
              onClick={handleClearVisible}
            >
              Clear
            </Button>
          </div>
        ) : null}
      </div>

      {/* Note when self-registration is enabled with no programs selected */}
      {selfRegistrationEnabled && savedIds.length === 0 && initialPrograms.length > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] p-3.5 text-sm text-[var(--status-warning)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Student Self-Registration is enabled, but no programs are authorized yet. Select one or
            more programs and save so students can register.
          </span>
        </div>
      ) : null}

      {/* Note when self-registration is disabled */}
      {!selfRegistrationEnabled && initialPrograms.length > 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          Public registration remains closed while Student Self-Registration is disabled. Saved
          program selections apply immediately once registration is enabled.
        </p>
      ) : null}

      {initialPrograms.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-center">
          <BookOpen className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[var(--text-primary)]">
            No active programs are available. Please configure programs in Academic Management.
          </p>
          <Link
            href="/admin/academic?tab=programs"
            className="mt-4 inline-flex h-9 items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
          >
            Go to Academic Management
          </Link>
        </div>
      ) : (
        <>
          {/* Filter Toolbar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search programs or departments..."
                aria-label="Search programs"
                className="pl-9"
              />
            </div>

            {campuses.length > 1 ? (
              <select
                value={campusFilter}
                onChange={(e) => setCampusFilter(e.target.value)}
                aria-label="Filter by campus"
                className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="ALL">All campuses</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}

            {structures.length > 1 ? (
              <select
                value={structureFilter}
                onChange={(e) => setStructureFilter(e.target.value)}
                aria-label="Filter by academic structure"
                className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="ALL">All structures</option>
                {structures.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {/* Program List */}
          {filteredPrograms.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center text-sm text-[var(--text-muted)]">
              No active programs match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {filteredPrograms.map((program) => {
                const checked = selectedIds.has(program.id);
                return (
                  <label
                    key={program.id}
                    className={cn(
                      "flex cursor-pointer items-start justify-between gap-3 rounded-[10px] border bg-[var(--bg-surface)] p-3.5 transition-colors",
                      checked
                        ? "border-[var(--status-success)]/45 bg-[var(--status-success-bg)]/35"
                        : "border-[var(--border-subtle)] hover:border-[var(--brand-primary)]/40",
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => toggleProgram(program.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border-strong)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {program.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
                          <span>{program.departmentName}</span>
                          {program.campusName ? (
                            <span className="inline-flex items-center gap-1">
                              <Building2
                                className="h-3 w-3 text-[var(--text-muted)]"
                                aria-hidden="true"
                              />
                              {program.campusName}
                            </span>
                          ) : null}
                          {program.divisionName ? (
                            <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-medium text-[var(--text-primary)]">
                              {program.divisionName}
                            </span>
                          ) : null}
                          {program.levelSummary ? (
                            <span className="text-[var(--text-muted)]">{program.levelSummary}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <Badge tone={checked ? "success" : "neutral"} className="shrink-0">
                      {checked ? "Enabled" : "Disabled"}
                    </Badge>
                  </label>
                );
              })}
            </div>
          )}

          {/* Save Bar */}
          <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[var(--text-secondary)]">
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {selectedIds.size}
              </span>{" "}
              of{" "}
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {initialPrograms.length}
              </span>{" "}
              active {initialPrograms.length === 1 ? "program" : "programs"} selected
            </p>

            <div className="flex items-center justify-end gap-2">
              {isDirty ? (
                <Button type="button" variant="secondary" disabled={saving} onClick={handleReset}>
                  Reset
                </Button>
              ) : null}
              <Button
                type="button"
                variant="primary"
                disabled={saving || !isDirty}
                onClick={handleSave}
                className="min-w-[180px]"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Saving...</span>
                  </>
                ) : (
                  "Save program settings"
                )}
              </Button>
            </div>
          </div>
        </>
      )}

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
