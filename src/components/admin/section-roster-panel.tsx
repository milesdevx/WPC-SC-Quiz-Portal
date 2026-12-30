"use client";

import { AlertCircle, CheckCircle2, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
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
    <div className="space-y-5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Manage enrollments & instructors
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Select a section, then enroll students or assign an instructor so they can access courses
          and quizzes.
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[260px] flex-1 space-y-1">
          <label
            htmlFor="roster-section"
            className="text-xs font-medium text-[var(--text-primary)]"
          >
            Target section
          </label>
          <select
            id="roster-section"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="h-10 w-full max-w-md rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setInstructorDrawerOpen(true)}
            disabled={!sectionId}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Assign & Manage Instructors</span>
          </Button>
          <Button type="button" onClick={() => setDrawerOpen(true)} disabled={!sectionId}>
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Enroll Students & Roster</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={enrollOne}
          className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
        >
          <label
            htmlFor="roster-student"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Enroll one student
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Enter the student&apos;s ID (e.g. <code className="font-mono">WPC/2026/001</code>) or
            email address.
          </p>
          <div className="flex gap-2">
            <Input
              id="roster-student"
              placeholder="e.g. WPC/2026/001 or student@wptc.edu.et"
              value={studentIdentifier}
              onChange={(e) => setStudentIdentifier(e.target.value)}
              required
            />
            <Button type="submit" disabled={busy}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Enroll</span>
            </Button>
          </div>
        </form>

        <form
          onSubmit={assignInstructor}
          className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
        >
          <label
            htmlFor="roster-instructor"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Assign instructor
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Enter the instructor&apos;s email or staff/employee ID (e.g.{" "}
            <code className="font-mono">EMP-020</code>).
          </p>
          <div className="flex gap-2">
            <Input
              id="roster-instructor"
              placeholder="e.g. tesfaye@wptc.edu.et or EMP-020"
              value={instructorIdentifier}
              onChange={(e) => setInstructorIdentifier(e.target.value)}
              required
            />
            <Button type="submit" variant="secondary" disabled={busy}>
              Assign
            </Button>
          </div>
        </form>
      </div>

      <div className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <label
          htmlFor="roster-csv"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Bulk enroll students
        </label>
        <p className="text-[11px] text-[var(--text-muted)]">
          Paste one Student ID or email per line. Duplicate enrollments are skipped automatically.
        </p>
        <textarea
          id="roster-csv"
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={"WPC/2026/001\nWPC/2026/002\nstudent@wptc.edu.et"}
          className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-muted)] p-2.5 font-mono text-xs"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !csvText.trim()}
          onClick={() => void enrollCsv()}
        >
          Enroll from list
        </Button>
      </div>

      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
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
    </div>
  );
}
