"use client";

import {
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  ListPlus,
  Loader2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import {
  type EnrollDeptOption,
  type EnrollProgramOption,
  EnrollStudentDrawer,
} from "@/components/admin/enroll-student-drawer";
import {
  type AssignmentCourseOption,
  type AssignmentSectionOption,
  InstructorAssignmentsDrawer,
} from "@/components/admin/instructor-assignments-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SectionRosterPanel({
  sections,
  courses = [],
  departments = [],
  programs = [],
}: {
  sections: AssignmentSectionOption[];
  courses?: AssignmentCourseOption[];
  departments?: EnrollDeptOption[];
  programs?: EnrollProgramOption[];
}) {
  const router = useRouter();
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [instructorDrawerOpen, setInstructorDrawerOpen] = useState(false);
  const [studentIdentifier, setStudentIdentifier] = useState("");
  const [csvText, setCsvText] = useState("");
  const [instructorIdentifier, setInstructorIdentifier] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pastedLineCount = useMemo(
    () =>
      csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean).length,
    [csvText],
  );

  async function enrollOne(e: FormEvent) {
    e.preventDefault();
    if (!sectionId) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${sectionId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIdentifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Enrollment failed.");
        return;
      }
      setMessage(
        `Enrolled ${data.enrolledCount} student(s) (skipped ${data.skippedDuplicates} duplicates).`,
      );
      setStudentIdentifier("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function enrollCsv() {
    if (!sectionId || !csvText.trim()) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${sectionId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "CSV enrollment failed.");
        return;
      }
      setMessage(
        `Bulk enrolled ${data.enrolledCount} student(s) from ${data.matchedCount} matches.`,
      );
      setCsvText("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function assignInstructor(e: FormEvent) {
    e.preventDefault();
    if (!sectionId) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/sections/${sectionId}/instructors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorIdentifier, isPrimary: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Assignment failed.");
        return;
      }
      setMessage(`Assigned instructor ${data.instructorName}.`);
      setInstructorIdentifier("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (sections.length === 0) return null;

  return (
    <section className="space-y-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Manage enrollments &amp; instructors
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Select a section to enroll students or assign instructors so they can access courses
              and quizzes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setInstructorDrawerOpen(true)}
            disabled={!sectionId}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:pointer-events-none disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            <span>Assign &amp; Manage Instructors</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            disabled={!sectionId}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-[#1b528c] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#154070] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b528c] disabled:pointer-events-none disabled:opacity-50"
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Enroll Students &amp; Roster</span>
          </button>
        </div>
      </div>

      {/* Target Section Selector */}
      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <label
          htmlFor="roster-section"
          className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
        >
          Target section
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <select
            id="roster-section"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="h-10 w-full max-w-lg rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <Badge tone="neutral">{sections.length} section(s)</Badge>
        </div>
      </div>

      {/* Single Enroll & Assign Instructor Cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={enrollOne}
          className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <label
                htmlFor="roster-student"
                className="block text-sm font-semibold text-[var(--text-primary)]"
              >
                Enroll one student
              </label>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Enter Student ID (e.g. <code className="font-mono">TTBSE/533/14</code>) or email.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Input
              id="roster-student"
              placeholder="e.g. TTBSE/533/14 or student@wptc.edu.et"
              value={studentIdentifier}
              onChange={(e) => setStudentIdentifier(e.target.value)}
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[8px] bg-[#1b528c] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#154070] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b528c] disabled:pointer-events-none disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Enroll</span>
            </button>
          </div>
        </form>

        <form
          onSubmit={assignInstructor}
          className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-info-bg)] text-[var(--status-info)]">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <label
                htmlFor="roster-instructor"
                className="block text-sm font-semibold text-[var(--text-primary)]"
              >
                Assign instructor
              </label>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Enter instructor email or staff ID (e.g. <code className="font-mono">EMP-020</code>
                ).
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Input
              id="roster-instructor"
              placeholder="e.g. tesfaye@wptc.edu.et or EMP-020"
              value={instructorIdentifier}
              onChange={(e) => setInstructorIdentifier(e.target.value)}
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[8px] bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:pointer-events-none disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Assign</span>
            </button>
          </div>
        </form>
      </div>

      {/* Bulk Enroll Card */}
      <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-success-bg)] text-[var(--status-success)]">
              <ListPlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <label
                htmlFor="roster-csv"
                className="block text-sm font-semibold text-[var(--text-primary)]"
              >
                Bulk enroll students
              </label>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Paste one Student ID or email per line. Duplicates are skipped automatically.
              </p>
            </div>
          </div>
          {pastedLineCount > 0 ? (
            <Badge tone="info">
              {pastedLineCount} line{pastedLineCount === 1 ? "" : "s"} ready
            </Badge>
          ) : null}
        </div>

        <textarea
          id="roster-csv"
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={"TTBSE/533/14\nTTBSE/534/14\nstudent@wptc.edu.et"}
          className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-muted)]/50 p-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
        />

        <div className="flex flex-wrap items-center justify-end gap-2">
          {csvText.trim() ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setCsvText("")}
            >
              Clear
            </Button>
          ) : null}
          <button
            type="button"
            disabled={busy || !csvText.trim()}
            onClick={() => void enrollCsv()}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-[8px] bg-emerald-700 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:pointer-events-none disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ListPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Enroll from list</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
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

      {drawerOpen && sectionId ? (
        <EnrollStudentDrawer
          sectionId={sectionId}
          sectionLabel={sections.find((s) => s.id === sectionId)?.label ?? "Selected section"}
          departments={departments}
          programs={programs}
          onClose={() => setDrawerOpen(false)}
          onChanged={() => router.refresh()}
        />
      ) : null}

      {instructorDrawerOpen && sectionId ? (
        <InstructorAssignmentsDrawer
          initialSectionId={sectionId}
          sections={sections}
          courses={courses}
          departments={departments}
          onClose={() => setInstructorDrawerOpen(false)}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </section>
  );
}
