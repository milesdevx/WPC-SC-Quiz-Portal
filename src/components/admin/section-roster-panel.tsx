"use client";

import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SectionRosterPanel({
  sections,
}: {
  sections: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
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
    <div className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
        Manage enrollments & instructors
      </h2>

      <select
        value={sectionId}
        onChange={(e) => setSectionId(e.target.value)}
        aria-label="Target section"
        className="h-10 w-full max-w-md rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
      >
        {sections.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>

      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={enrollOne} className="flex gap-2">
          <Input
            placeholder="Student ID or email"
            value={studentIdentifier}
            onChange={(e) => setStudentIdentifier(e.target.value)}
            required
          />
          <Button type="submit" disabled={busy}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Enroll</span>
          </Button>
        </form>

        <form onSubmit={assignInstructor} className="flex gap-2">
          <Input
            placeholder="Instructor email or employee ID"
            value={instructorIdentifier}
            onChange={(e) => setInstructorIdentifier(e.target.value)}
            required
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            Assign instructor
          </Button>
        </form>
      </div>

      <div className="space-y-2">
        <textarea
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Bulk enroll students (one student ID or email per line)"
          className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 font-mono text-xs"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !csvText.trim()}
          onClick={() => void enrollCsv()}
        >
          Enroll from CSV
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
    </div>
  );
}
