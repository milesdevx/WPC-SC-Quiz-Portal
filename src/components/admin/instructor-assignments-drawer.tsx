"use client";

import { AlertCircle, CheckCircle2, RotateCcw, Search, Trash2, UserCheck, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AssignmentRow {
  id: string;
  isPrimary: boolean;
  instructorId: string;
  sectionId: string;
  instructor: {
    id: string;
    fullName: string;
    employeeId: string | null;
    username: string | null;
    email: string | null;
    department: { code: string; name: string } | null;
  };
  section: {
    id: string;
    code: string;
    name: string;
    term: { id: string; code: string; name: string };
    course: {
      id: string;
      code: string;
      title: string;
      division: { id: string; shortName: string } | null;
      campus: { id: string; name: string } | null;
      department: { id: string; code: string; name: string };
      program: { id: string; code: string; name: string } | null;
    };
  };
}

interface InstructorOption {
  id: string;
  fullName: string;
  employeeId: string | null;
  username: string | null;
  email: string | null;
  department: { name: string } | null;
}

export interface AssignmentSectionOption {
  id: string;
  label: string;
  courseId: string;
  termId?: string;
}

export interface AssignmentCourseOption {
  id: string;
  code: string;
  title: string;
  departmentId: string;
}

export interface AssignmentDeptOption {
  id: string;
  name: string;
  divisionId: string | null;
}

export function InstructorAssignmentsDrawer({
  initialSectionId,
  sections,
  courses,
  departments,
  onClose,
  onChanged,
}: {
  initialSectionId: string;
  sections: AssignmentSectionOption[];
  courses: AssignmentCourseOption[];
  departments: AssignmentDeptOption[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<AssignmentRow[]>([]);
  const [instructors, setInstructors] = useState<InstructorOption[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  // Filters
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [instructorFilter, setInstructorFilter] = useState("");

  // Assign form
  const [assignSectionId, setAssignSectionId] = useState(initialSectionId || sections[0]?.id || "");
  const [assignInstructorId, setAssignInstructorId] = useState("");
  const [isPrimary, setIsPrimary] = useState(true);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) params.set("q", q.trim());
      if (deptFilter) params.set("departmentId", deptFilter);
      if (courseFilter) params.set("courseId", courseFilter);
      if (sectionFilter) params.set("sectionId", sectionFilter);
      if (instructorFilter) params.set("instructorId", instructorFilter);

      const res = await fetch(`/api/v1/teaching-assignments?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error?.message ?? "Failed to load teaching assignments.");
        return;
      }
      const data = await res.json();
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
      setInstructors(data.instructors ?? []);
    } finally {
      setLoading(false);
    }
  }, [page, q, deptFilter, courseFilter, sectionFilter, instructorFilter]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const filteredCourses = useMemo(
    () => (deptFilter ? courses.filter((c) => c.departmentId === deptFilter) : courses),
    [courses, deptFilter],
  );
  const filteredSections = useMemo(
    () => (courseFilter ? sections.filter((s) => s.courseId === courseFilter) : sections),
    [sections, courseFilter],
  );

  function resetFilters() {
    setQ("");
    setDeptFilter("");
    setCourseFilter("");
    setSectionFilter("");
    setInstructorFilter("");
    setPage(1);
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (!assignSectionId || !assignInstructorId) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${assignSectionId}/instructors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorId: assignInstructorId, isPrimary }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not assign instructor.");
        return;
      }
      setMessage(`Assigned ${data.instructorName} successfully.`);
      setAssignInstructorId("");
      await loadAssignments();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(row: AssignmentRow) {
    if (
      !window.confirm(
        `Remove ${row.instructor.fullName} from ${row.section.course.code} — ${row.section.code}? Course, section, and student enrollments will be preserved.`,
      )
    ) {
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/sections/${row.sectionId}/instructors?instructorId=${encodeURIComponent(row.instructorId)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not remove assignment.");
        return;
      }
      setMessage(`Removed ${row.instructor.fullName} from ${row.section.course.code}.`);
      await loadAssignments();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-instructor-title"
    >
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Close instructor assignments drawer"
        onClick={onClose}
      />
      <aside className="flex h-full w-full max-w-4xl flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2
              id="assign-instructor-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Assign & Manage Instructors
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Filter by department, course, section, or instructor. Removing an assignment preserves
              courses, sections, and student enrollments.
            </p>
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

        {/* Assign form */}
        <form
          onSubmit={handleAssign}
          className="grid gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] px-6 py-4 sm:grid-cols-4 sm:items-end"
        >
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="assign-sec" className="text-xs font-medium text-[var(--text-primary)]">
              Course section
            </label>
            <select
              id="assign-sec"
              value={assignSectionId}
              onChange={(e) => setAssignSectionId(e.target.value)}
              required
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="assign-inst" className="text-xs font-medium text-[var(--text-primary)]">
              Instructor
            </label>
            <select
              id="assign-inst"
              value={assignInstructorId}
              onChange={(e) => setAssignInstructorId(e.target.value)}
              required
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="">Select instructor</option>
              {instructors.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.fullName}
                  {inst.employeeId
                    ? ` (${inst.employeeId})`
                    : inst.username
                      ? ` (${inst.username})`
                      : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
              />
              Primary instructor
            </label>
            <Button type="submit" disabled={busy || !assignSectionId || !assignInstructorId}>
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              <span>Assign Instructor</span>
            </Button>
          </div>
        </form>

        {/* Dependent Filters */}
        <div className="grid gap-2 border-b border-[var(--border-subtle)] px-6 py-3 sm:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search
              className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search instructor name, ID, email"
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setCourseFilter("");
              setSectionFilter("");
              setPage(1);
            }}
            className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs"
          >
            <option value="">All depts</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => {
              setCourseFilter(e.target.value);
              setSectionFilter("");
              setPage(1);
            }}
            className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs"
          >
            <option value="">All courses</option>
            {filteredCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by section"
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs"
          >
            <option value="">All sections</option>
            {filteredSections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <Button type="button" variant="secondary" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </Button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {loading ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              Loading assignments…
            </p>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Instructor</th>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">Course / Section</th>
                  <th className="py-2 pr-3">Term</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {items.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-[var(--text-primary)]">
                        {row.instructor.fullName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {row.instructor.email ?? row.instructor.username ?? "—"}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                      {row.instructor.employeeId ?? "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                      {row.section.course.department.name}
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      <p className="font-medium text-[var(--text-primary)]">
                        {row.section.course.code} — {row.section.code}
                      </p>
                      <p className="text-[var(--text-muted)]">{row.section.course.title}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">
                      {row.section.term.code}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={row.isPrimary ? "success" : "neutral"}>
                        {row.isPrimary ? "Primary" : "Assigned"}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Remove ${row.instructor.fullName} from ${row.section.course.code}`}
                        onClick={() => void handleRemove(row)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[var(--text-muted)]">
                      No teaching assignments match the current filters.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-6 py-3 text-xs text-[var(--text-secondary)]">
          <span>
            Page {page} of {totalPages} ({total} assignment{total === 1 ? "" : "s"})
          </span>
          <div className="flex gap-2">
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
            <Button size="sm" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
