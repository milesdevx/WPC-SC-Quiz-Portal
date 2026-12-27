"use client";

import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateDepartmentForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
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
        body: JSON.stringify({ code, name, colorHex }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create department.");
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
        <Input
          placeholder="Code (e.g. CIVL)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder="Department name"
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
              {d.name} ({d.code})
            </option>
          ))}
        </select>
        <Input
          placeholder="Code (e.g. IT-L4)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder="Program name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Button type="submit" disabled={busy}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add program</span>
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
}: {
  departments: Array<{ id: string; code: string; name: string }>;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [creditHours, setCreditHours] = useState("3");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
              {d.name} ({d.code})
            </option>
          ))}
        </select>
        <Input
          placeholder="Code (e.g. ICT101)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder="Course title"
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
            value={creditHours}
            onChange={(e) => setCreditHours(e.target.value)}
            className="w-20"
          />
          <Button type="submit" disabled={busy} className="flex-1">
            Add
          </Button>
        </div>
      </div>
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
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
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
      <div className="grid gap-3 sm:grid-cols-5">
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          required
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm sm:col-span-2"
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
        <select
          value={termId}
          onChange={(e) => setTermId(e.target.value)}
          required
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          {terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.code}
            </option>
          ))}
        </select>
        <Input placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} required />
        <div className="flex gap-2">
          <Input
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Button type="submit" disabled={busy || !courseId || !termId}>
            Add
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CreateTermForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, name, startDate, endDate, isCurrent: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create term.");
        return;
      }
      setCode("");
      setName("");
      setStartDate("");
      setEndDate("");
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
        <Input
          placeholder="Code (2026-S2)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder="Term name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          required
        />
        <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        <Button type="submit" disabled={busy}>
          Add term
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
