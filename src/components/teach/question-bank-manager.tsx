"use client";

import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CourseOption {
  id: string;
  code: string;
  title: string;
}

export interface QuestionListItem {
  id: string;
  type: string;
  difficulty: string;
  currentVersionNo: number;
  course: { id: string; code: string; title: string };
  topic: { name: string } | null;
  tags: string[];
  stem: string;
  marks: string;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  SINGLE_CHOICE: "Single choice",
  MULTIPLE_CHOICE: "Multiple choice",
  TRUE_FALSE: "True / False",
  MATCHING: "Matching",
  ORDERING: "Ordering",
  FILL_IN_BLANK: "Fill in the blank",
  NUMERIC: "Numeric",
  SHORT_ANSWER: "Short answer",
  ESSAY: "Essay",
};

const TEMPLATE_CSV =
  "type,difficulty,marks,topic,stem,optionA,optionB,optionC,optionD,correct,explanation\n" +
  "SINGLE_CHOICE,EASY,2,Basics,What is 2 + 2?,3,4,5,6,B,Basic arithmetic\n" +
  "TRUE_FALSE,EASY,1,Networking,HTTP uses port 80 by default.,True,False,,,A,Standard HTTP port\n";

export function QuestionBankManager({
  courses,
  items,
  canEdit,
}: {
  courses: CourseOption[];
  items: QuestionListItem[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [type, setType] = useState("SINGLE_CHOICE");
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [topicName, setTopicName] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [marks, setMarks] = useState("1");
  const [stem, setStem] = useState("");
  const [explanation, setExplanation] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctKey, setCorrectKey] = useState("A");
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mediaName, setMediaName] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    invalidCount: number;
    rows: Array<{
      rowNumber: number;
      type: string;
      stem: string;
      valid: boolean;
      errors: string[];
    }>;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleImageUpload(file: File | null) {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/v1/media/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Image upload failed.");
      return;
    }
    setMediaId(data.item.id);
    setMediaName(data.item.originalName);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const options =
        type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE"
          ? [
              { key: "A", text: type === "TRUE_FALSE" ? "True" : optA },
              { key: "B", text: type === "TRUE_FALSE" ? "False" : optB },
              { key: "C", text: type === "TRUE_FALSE" ? "" : optC },
              { key: "D", text: type === "TRUE_FALSE" ? "" : optD },
            ]
              .filter((o) => o.text.trim().length > 0)
              .map((o) => ({
                optionKey: o.key,
                text: o.text,
                isCorrect: correctKey
                  .toUpperCase()
                  .split(/[;,]/)
                  .map((s) => s.trim())
                  .includes(o.key),
                weight: 0,
              }))
          : [];

      const res = await fetch("/api/v1/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          topicName,
          type,
          difficulty,
          marks: Number(marks),
          negativeMarks: 0,
          stem,
          explanation,
          mediaId,
          tags: tagsText
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          options,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not save question.");
        return;
      }
      setMessage("Question saved (version 1).");
      setStem("");
      setExplanation("");
      setOptA("");
      setOptB("");
      setOptC("");
      setOptD("");
      setMediaId(null);
      setMediaName(null);
      setShowCreate(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicate(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/questions/${id}/duplicate`, { method: "POST" });
    if (!res.ok) {
      const data = await res.json();
      setError(data?.error?.message ?? "Could not duplicate question.");
      return;
    }
    setMessage("Question duplicated.");
    router.refresh();
  }

  async function handleArchive(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/questions/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      setError(data?.error?.message ?? "Could not archive question.");
      return;
    }
    setMessage("Question archived.");
    router.refresh();
  }

  async function handleImport(mode: "preview" | "commit") {
    if (!importFile || !courseId) return;
    setError(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("courseId", courseId);
      fd.append("mode", mode);
      fd.append("file", importFile);
      const res = await fetch("/api/v1/questions/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Import failed.");
        return;
      }
      if (mode === "preview") {
        setImportPreview(data);
      } else {
        setMessage(`Imported ${data.importedCount} question(s).`);
        setImportPreview(null);
        setImportFile(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  function downloadTemplate() {
    const blob = new Blob([`\uFEFF${TEMPLATE_CSV}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wpcsc-questions-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Question bank</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {items.length} question{items.length === 1 ? "" : "s"} &middot;{" "}
            {canEdit ? "Assigned courses only" : "Read-only department view"}
          </p>
        </div>
        {canEdit && courses.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={downloadTemplate}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>CSV template</span>
            </Button>
            <Button onClick={() => setShowCreate((v) => !v)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{showCreate ? "Close editor" : "New question"}</span>
            </Button>
          </div>
        ) : null}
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

      {canEdit && showCreate ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>
            <Input
              type="number"
              step="0.5"
              min="0.5"
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              placeholder="Marks"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              placeholder="Topic (optional)"
            />
            <Input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma separated)"
            />
          </div>

          <textarea
            rows={4}
            required
            value={stem}
            onChange={(e) => setStem(e.target.value)}
            placeholder="Question stem (supports sanitized HTML, <code>, math $...$, and Amharic Unicode)"
            className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
          />

          {type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="Option A"
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                required
              />
              <Input
                placeholder="Option B"
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                required
              />
              <Input
                placeholder="Option C"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
              />
              <Input
                placeholder="Option D"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
              />
              <Input
                placeholder="Correct key(s), e.g. A or A,C"
                value={correctKey}
                onChange={(e) => setCorrectKey(e.target.value)}
                required
              />
            </div>
          ) : null}

          <textarea
            rows={2}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explanation (shown only after results are released)"
            className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              <span>{mediaName ? `Attached: ${mediaName}` : "Attach image (PNG/JPEG/WebP)"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => void handleImageUpload(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save question"}
            </Button>
          </div>
        </form>
      ) : null}

      {canEdit && courses.length > 0 ? (
        <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Import questions from CSV or Excel (.xlsx)
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] ?? null);
                setImportPreview(null);
              }}
              className="text-sm"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={!importFile || busy}
              onClick={() => void handleImport("preview")}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Preview</span>
            </Button>
            {importPreview && importPreview.invalidCount === 0 && importPreview.validCount > 0 ? (
              <Button size="sm" disabled={busy} onClick={() => void handleImport("commit")}>
                Import {importPreview.validCount} question(s)
              </Button>
            ) : null}
          </div>
          {importPreview ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Total: {importPreview.totalRows} &middot; Valid: {importPreview.validCount} &middot;
              Invalid: {importPreview.invalidCount}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="py-2 pr-4">Question</th>
              <th className="py-2 pr-4">Course</th>
              <th className="py-2 pr-4">Type</th>
              <th className="py-2 pr-4">Difficulty</th>
              <th className="py-2 pr-4">Marks</th>
              <th className="py-2 pr-4">Version</th>
              {canEdit ? <th className="py-2 text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {items.map((q) => (
              <tr key={q.id}>
                <td className="max-w-md truncate py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                  {q.stem.replace(/<[^>]+>/g, "")}
                </td>
                <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                  {q.course.code}
                </td>
                <td className="py-2.5 pr-4 text-xs">{QUESTION_TYPE_LABELS[q.type] ?? q.type}</td>
                <td className="py-2.5 pr-4">
                  <Badge tone="neutral">{q.difficulty}</Badge>
                </td>
                <td className="py-2.5 pr-4 tabular-nums">{q.marks}</td>
                <td className="py-2.5 pr-4 tabular-nums text-xs">v{q.currentVersionNo}</td>
                {canEdit ? (
                  <td className="py-2.5 text-right">
                    <div className="inline-flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Duplicate question"
                        onClick={() => void handleDuplicate(q.id)}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Archive question"
                        onClick={() => void handleArchive(q.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={canEdit ? 7 : 6}
                  className="py-10 text-center text-sm text-[var(--text-muted)]"
                >
                  No questions yet. Create your first question or import a CSV/Excel file.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
