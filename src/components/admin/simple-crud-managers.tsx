"use client";

import { AlertCircle, Calendar, CheckCircle2, Layers, Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateDepartmentForm({
  divisions,
}: {
  divisions: Array<{ id: string; code: string; shortName: string }>;
}) {
  const router = useRouter();
  const [divisionId, setDivisionId] = useState(divisions[0]?.id ?? "");
  const [name, setName] = useState("");
  const [colorHex, setColorHex] = useState("#1b528c");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          divisionId: divisionId || undefined,
          name,
          colorHex,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create department.");
        return;
      }
      setName("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <select
          aria-label="Academic program"
          value={divisionId}
          onChange={(e) => setDivisionId(e.target.value)}
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          {divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.shortName}
            </option>
          ))}
        </select>
        <Input
          placeholder="Department name (e.g. Computer Science)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="sm:col-span-2"
        />
        <div className="flex gap-2">
          <input
            type="color"
            value={colorHex}
            onChange={(e) => setColorHex(e.target.value)}
            aria-label="Department color"
            className="h-10 w-12 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1"
          />
          <Button type="submit" disabled={busy} className="flex-1">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function ArchiveButton({ endpoint, label }: { endpoint: string; label: string }) {
  const router = useRouter();
  async function handleArchive() {
    const res = await fetch(endpoint, { method: "DELETE" });
    if (res.ok) router.refresh();
  }
  return (
    <Button size="sm" variant="ghost" aria-label={label} onClick={() => void handleArchive()}>
      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );
}

export function CreateProgramForm({
  departments,
}: {
  departments: Array<{ id: string; code: string; name: string }>;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ departmentId, code, name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create program.");
        return;
      }
      setCode("");
      setName("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          required
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <Input
          placeholder="Code (e.g. IT-L4 or BSC-CS)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder="Name (e.g. BSc in Computer Science)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Button type="submit" disabled={busy}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add study program</span>
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CreateCourseForm({
  departments,
  studyPrograms = [],
}: {
  departments: Array<{ id: string; code: string; name: string }>;
  studyPrograms?: Array<{ code: string; name: string; departmentId: string }>;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [creditHours, setCreditHours] = useState("3");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const deptPrograms = studyPrograms.filter((p) => p.departmentId === departmentId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ departmentId, code, title, creditHours: Number(creditHours) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create course.");
        return;
      }
      setCode("");
      setTitle("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-5">
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          required
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <div>
          <Input
            list="course-study-program-codes"
            placeholder="Code (e.g. ICT101 or CS201)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
          {deptPrograms.length > 0 ? (
            <datalist id="course-study-program-codes">
              {deptPrograms.map((p) => (
                <option key={`${p.departmentId}-${p.code}`} value={p.code}>
                  {p.name}
                </option>
              ))}
            </datalist>
          ) : null}
        </div>
        <Input
          placeholder="Title (e.g. Operating Systems)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className="sm:col-span-2"
        />
        <div className="flex gap-2">
          <Input
            type="number"
            min={1}
            max={20}
            aria-label="Credit hours"
            title="Credit hours (1–20)"
            placeholder="Credits"
            value={creditHours}
            onChange={(e) => setCreditHours(e.target.value)}
            className="w-20"
          />
          <Button type="submit" disabled={busy} className="flex-1">
            Add
          </Button>
        </div>
      </div>
      {deptPrograms.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[var(--text-muted)]">Study Program codes:</span>
          {deptPrograms.map((p) => (
            <button
              key={`${p.departmentId}-${p.code}`}
              type="button"
              onClick={() => setCode(p.code)}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary-soft)]"
            >
              {p.code}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CreateSectionForm({
  courses,
  terms,
}: {
  courses: Array<{ id: string; code: string; title: string }>;
  terms: Array<{ id: string; code: string; name: string }>;
}) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const [code, setCode] = useState("SEC-A");
  const [name, setName] = useState("Section A");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, termId, code, name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create section.");
        return;
      }
      setMessage(`Created section "${name}" (${code}).`);
      setCode("");
      setName("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs"
    >
      <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] pb-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
          <Layers className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Create section</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Add a class section to a course and term before enrolling students or assigning
            instructors.
          </p>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="sec-course" className="text-xs font-medium text-[var(--text-primary)]">
            Course <span className="text-[var(--status-danger)]">*</span>
          </label>
          <select
            id="sec-course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            required
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sec-term" className="text-xs font-medium text-[var(--text-primary)]">
            Term <span className="text-[var(--status-danger)]">*</span>
          </label>
          <select
            id="sec-term"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            required
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="sec-code" className="text-xs font-medium text-[var(--text-primary)]">
            Section code <span className="text-[var(--status-danger)]">*</span>
          </label>
          <Input
            id="sec-code"
            placeholder="e.g. SEC-A"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sec-name" className="text-xs font-medium text-[var(--text-primary)]">
            Section name <span className="text-[var(--status-danger)]">*</span>
          </label>
          <Input
            id="sec-name"
            placeholder="e.g. Section A"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <Button
          type="submit"
          disabled={busy || !courseId || !termId}
          className="h-10 bg-[var(--brand-primary)] px-4 text-white shadow-xs hover:opacity-95"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Create section</span>
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}
    </form>
  );
}

export function CreateTermForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isCurrent, setIsCurrent] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const startDateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, startDate, endDate, isCurrent }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create term.");
        return;
      }
      setName("");
      setStartDate("");
      setEndDate("");
      setIsCurrent(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="space-y-1 sm:col-span-1">
          <label htmlFor="term-name" className="text-xs font-medium text-[var(--text-primary)]">
            Term name
          </label>
          <Input
            id="term-name"
            placeholder="e.g. 2026/27 Semester 1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="term-start" className="text-xs font-medium text-[var(--text-primary)]">
            Start date
          </label>
          <div className="flex items-center gap-1.5">
            <input
              ref={startDateRef}
              id="term-start"
              type="date"
              min="2020-01-01"
              max="2099-12-31"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open start date picker"
              onClick={() => startDateRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="term-end" className="text-xs font-medium text-[var(--text-primary)]">
            End date
          </label>
          <div className="flex items-center gap-1.5">
            <input
              ref={endDateRef}
              id="term-end"
              type="date"
              min={startDate || "2020-01-01"}
              max="2099-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open end date picker"
              onClick={() => endDateRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <Button type="submit" disabled={busy}>
          Add term
        </Button>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
        <input
          type="checkbox"
          checked={isCurrent}
          onChange={(e) => setIsCurrent(e.target.checked)}
          className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
        />
        Set as current active term
      </label>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}
