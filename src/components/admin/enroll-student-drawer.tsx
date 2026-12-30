"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface EligibleStudent {
  id: string;
  fullName: string;
  username: string | null;
  studentId: string | null;
  email: string | null;
  department: { id: string; code: string; name: string } | null;
  program: { id: string; code: string; name: string } | null;
  isEnrolled: boolean;
}

interface EnrolledRow {
  id: string;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    username: string | null;
    studentId: string | null;
    email: string | null;
    status: string;
    department: { code: string; name: string } | null;
    program: { code: string; name: string } | null;
  };
}

interface SectionMeta {
  id: string;
  code: string;
  name: string;
  capacity: number | null;
  enrolledCount: number;
  remainingSeats: number | null;
  course: { code: string; title: string; departmentId: string; divisionId: string | null };
  term: { code: string; name: string };
}

export interface EnrollDeptOption {
  id: string;
  name: string;
  divisionId: string | null;
}

export interface EnrollProgramOption {
  id: string;
  name: string;
  departmentId: string;
  divisionId: string | null;
}

function csvSafeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function EnrollStudentDrawer({
  sectionId,
  sectionLabel,
  departments,
  programs,
  onClose,
  onChanged,
}: {
  sectionId: string;
  sectionLabel: string;
  departments: EnrollDeptOption[];
  programs: EnrollProgramOption[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<"enroll" | "roster">("enroll");
  const [sectionMeta, setSectionMeta] = useState<SectionMeta | null>(null);
  const [roster, setRoster] = useState<EnrolledRow[]>([]);
  const [students, setStudents] = useState<EligibleStudent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [programFilter, setProgramFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadRoster = useCallback(async () => {
    const res = await fetch(`/api/v1/sections/${sectionId}/enrollments`, { cache: "no-store" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data?.error?.message ?? "Failed to load section roster.");
      return;
    }
    const data = await res.json();
    setSectionMeta(data.section);
    setRoster(data.items ?? []);
  }, [sectionId]);

  const loadEligible = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (query.trim()) params.set("q", query.trim());
      if (departmentFilter) params.set("departmentId", departmentFilter);
      if (programFilter) params.set("programId", programFilter);

      const res = await fetch(
        `/api/v1/sections/${sectionId}/eligible-students?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error?.message ?? "Failed to load eligible students.");
        return;
      }
      const data = await res.json();
      setStudents(data.items ?? []);
      setTotal(data.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [sectionId, page, query, departmentFilter, programFilter]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    void loadEligible();
  }, [loadEligible]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const filteredDepartments = useMemo(() => {
    const divId = sectionMeta?.course.divisionId;
    return divId ? departments.filter((d) => !d.divisionId || d.divisionId === divId) : departments;
  }, [departments, sectionMeta]);

  const filteredPrograms = useMemo(() => {
    const divId = sectionMeta?.course.divisionId;
    let list = divId ? programs.filter((p) => !p.divisionId || p.divisionId === divId) : programs;
    if (departmentFilter) list = list.filter((p) => p.departmentId === departmentFilter);
    return list;
  }, [programs, sectionMeta, departmentFilter]);

  const selectableOnPage = useMemo(() => students.filter((s) => !s.isEnrolled), [students]);

  const allSelectedOnPage =
    selectableOnPage.length > 0 && selectableOnPage.every((s) => selectedIds.has(s.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelectedOnPage) {
        for (const s of selectableOnPage) next.delete(s.id);
      } else {
        for (const s of selectableOnPage) next.add(s.id);
      }
      return next;
    });
  }

  async function enrollSelected() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Enroll ${selectedIds.size} selected student(s) into ${sectionLabel}?`)) {
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${sectionId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIds: Array.from(selectedIds) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Enrollment failed.");
        return;
      }
      setMessage(
        `Enrolled ${data.enrolledCount} student(s)${data.skippedDuplicates ? ` (skipped ${data.skippedDuplicates} duplicates)` : ""}.`,
      );
      setSelectedIds(new Set());
      await Promise.all([loadRoster(), loadEligible()]);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function enrollEntireDepartment() {
    if (!departmentFilter) return;
    const deptName = departments.find((d) => d.id === departmentFilter)?.name ?? "this department";
    if (
      !window.confirm(
        `Enroll ALL eligible active students from ${deptName}${programFilter ? " (selected program)" : ""} into ${sectionLabel}? Already-enrolled students will be skipped.`,
      )
    ) {
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${sectionId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: departmentFilter,
          ...(programFilter ? { programId: programFilter } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Department enrollment failed.");
        return;
      }
      setMessage(
        `Enrolled ${data.enrolledCount} student(s) from ${deptName} (skipped ${data.skippedDuplicates} already enrolled).`,
      );
      setSelectedIds(new Set());
      await Promise.all([loadRoster(), loadEligible()]);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function removeEnrollment(row: EnrolledRow) {
    if (
      !window.confirm(
        `Remove ${row.student.fullName} from this section? Existing exam attempts and grades will be preserved.`,
      )
    ) {
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/sections/${sectionId}/enrollments?studentId=${encodeURIComponent(row.student.id)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not remove enrollment.");
        return;
      }
      setMessage(`Removed ${row.student.fullName} from ${sectionLabel}.`);
      await Promise.all([loadRoster(), loadEligible()]);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  function exportRosterCsv() {
    const header = ["Full Name", "Student ID", "Username", "Email", "Department", "Program"];
    const rows = roster.map((r) => [
      csvSafeCell(r.student.fullName),
      csvSafeCell(r.student.studentId ?? ""),
      csvSafeCell(r.student.username ?? ""),
      csvSafeCell(r.student.email ?? ""),
      csvSafeCell(r.student.department?.name ?? ""),
      csvSafeCell(r.student.program?.name ?? ""),
    ]);
    const csv = `\uFEFF${[header.map(csvSafeCell).join(","), ...rows.map((r) => r.join(","))].join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roster-${sectionMeta?.course.code ?? "section"}-${sectionMeta?.code ?? "list"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enroll-drawer-title"
    >
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Close enrollment drawer"
        onClick={onClose}
      />
      <aside className="flex h-full w-full max-w-3xl flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2
              id="enroll-drawer-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Enroll Students
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{sectionLabel}</p>
            {sectionMeta ? (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Enrolled:{" "}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {sectionMeta.enrolledCount}
                </strong>
                {sectionMeta.capacity !== null ? (
                  <>
                    {" "}
                    / {sectionMeta.capacity} ({sectionMeta.remainingSeats} seats left)
                  </>
                ) : (
                  " (no capacity limit)"
                )}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[var(--border-subtle)] px-6 pt-3">
          <button
            type="button"
            onClick={() => setTab("enroll")}
            className={`inline-flex items-center gap-1.5 rounded-t-[8px] border-b-2 px-3 py-2 text-sm font-medium ${
              tab === "enroll"
                ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Select Students</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("roster")}
            className={`inline-flex items-center gap-1.5 rounded-t-[8px] border-b-2 px-3 py-2 text-sm font-medium ${
              tab === "roster"
                ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Enrolled Roster ({roster.length})</span>
          </button>
        </div>

        {/* Alerts */}
        {error ? (
          <div
            role="alert"
            className="mx-6 mt-4 flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
        {message ? (
          <div
            role="status"
            className="mx-6 mt-4 flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </div>
        ) : null}

        {/* Content */}
        {tab === "enroll" ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Filters */}
            <div className="grid gap-2 border-b border-[var(--border-subtle)] px-6 py-4 sm:grid-cols-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Name, ID, username, email"
                  className="pl-9"
                />
              </div>
              <select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setProgramFilter("");
                  setPage(1);
                }}
                className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">All departments</option>
                {filteredDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by program"
                value={programFilter}
                onChange={(e) => {
                  setProgramFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">All programs</option>
                {filteredPrograms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-muted)] px-6 py-2.5 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-medium text-[var(--text-primary)]">
                  {selectedIds.size} selected
                </span>
                {selectedIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-[var(--brand-primary)] hover:underline"
                  >
                    Clear selection
                  </button>
                ) : null}
              </div>
              {departmentFilter ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void enrollEntireDepartment()}
                >
                  Enroll entire department
                </Button>
              ) : null}
            </div>

            {/* Table */}
            <div className="flex-1 overflow-y-auto px-6 py-3">
              {loading ? (
                <p className="py-10 text-center text-sm text-[var(--text-muted)]">
                  Loading eligible students…
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="w-10 py-2 pr-2">
                        <input
                          type="checkbox"
                          aria-label="Select all available students on page"
                          checked={allSelectedOnPage}
                          disabled={selectableOnPage.length === 0}
                          onChange={toggleAllOnPage}
                          className="h-4 w-4 accent-[var(--brand-primary)]"
                        />
                      </th>
                      <th className="py-2 pr-3">Student</th>
                      <th className="py-2 pr-3">ID / Username</th>
                      <th className="py-2 pr-3">Program</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${s.fullName}`}
                            checked={selectedIds.has(s.id)}
                            disabled={s.isEnrolled}
                            onChange={() => toggleOne(s.id)}
                            className="h-4 w-4 accent-[var(--brand-primary)] disabled:opacity-40"
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[var(--text-primary)]">{s.fullName}</p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {s.department?.name ?? "—"}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                          {s.studentId ?? s.username ?? s.email ?? "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                          {s.program?.code ?? "—"}
                        </td>
                        <td className="py-2.5">
                          {s.isEnrolled ? (
                            <Badge tone="neutral">Enrolled</Badge>
                          ) : (
                            <Badge tone="success">Available</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                    {students.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-sm text-[var(--text-muted)]"
                        >
                          No eligible students match your filter in this division.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>
                  Page {page} of {totalPages} ({total} total)
                </span>
                {page > 1 ? (
                  <Button size="sm" variant="secondary" onClick={() => setPage((p) => p - 1)}>
                    Prev
                  </Button>
                ) : null}
                {page < totalPages ? (
                  <Button size="sm" variant="secondary" onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Close
                </Button>
                <Button
                  disabled={busy || selectedIds.size === 0}
                  onClick={() => void enrollSelected()}
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Enroll Selected ({selectedIds.size})</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] px-6 py-2.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {roster.length} enrolled student(s)
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={roster.length === 0}
                onClick={exportRosterCsv}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-3">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">ID / Username</th>
                    <th className="py-2 pr-3">Program</th>
                    <th className="py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {roster.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-[var(--text-primary)]">
                          {r.student.fullName}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {r.student.department?.name ?? "—"}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                        {r.student.studentId ?? r.student.username ?? r.student.email ?? "—"}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                        {r.student.program?.code ?? "—"}
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Remove ${r.student.fullName}`}
                          onClick={() => void removeEnrollment(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {roster.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-10 text-center text-sm text-[var(--text-muted)]"
                      >
                        No students enrolled in this section yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
