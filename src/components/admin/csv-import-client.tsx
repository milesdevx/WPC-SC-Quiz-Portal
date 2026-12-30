"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface PreviewRow {
  rowNumber: number;
  fullName: string;
  role: string;
  studentId: string;
  email: string;
  departmentCode: string;
  valid: boolean;
  errors: string[];
}

interface CredentialRow {
  fullName: string;
  role: string;
  studentId: string | null;
  email: string | null;
  temporaryPassword: string;
}

const TEMPLATE_CSV =
  "fullName,role,studentId,employeeId,email,departmentCode\n" +
  "Abebe Kebede,STUDENT,WPC/2026/101,,abebe@wptc.edu.et,ICT\n" +
  "Tigist Alemu,INSTRUCTOR,,EMP/102,tigist@wptc.edu.et,ELEC\n";

const COLUMNS = [
  { name: "fullName", note: "Required" },
  { name: "role", note: "STUDENT / INSTRUCTOR / DEPT_HEAD" },
  { name: "studentId", note: "Required for students" },
  { name: "employeeId", note: "For staff" },
  { name: "email", note: "Optional" },
  { name: "departmentCode", note: "Department code" },
];

export function CsvImportClient() {
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<{
    totalRows: number;
    validCount: number;
    invalidCount: number;
    rows: PreviewRow[];
  } | null>(null);
  const [credentials, setCredentials] = useState<CredentialRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentStep = credentials ? 3 : preview ? 2 : 1;

  function downloadTemplate() {
    const blob = new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wpcsc-users-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadCredentials() {
    if (!credentials) return;
    const csvSafe = (v: string | null | undefined) => {
      const s = v ?? "";
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = "fullName,role,studentId,email,temporaryPassword\n";
    const body = credentials
      .map(
        (c) =>
          `${csvSafe(c.fullName)},${csvSafe(c.role)},${csvSafe(c.studentId)},${csvSafe(c.email)},${csvSafe(c.temporaryPassword)}`,
      )
      .join("\n");
    const blob = new Blob([`\uFEFF${header}${body}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wpcsc-imported-temporary-passwords.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileChange(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    setPreview(null);
    setCredentials(null);
    setError(null);
  }

  function clearInput() {
    setFileName(null);
    setCsvText("");
    setPreview(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function runPreview() {
    setError(null);
    setCredentials(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/users/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Preview failed.");
        return;
      }
      setPreview(data);
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  async function runCommit() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/users/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "commit", csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Import failed.");
        return;
      }
      setCredentials(data.credentials);
      setPreview(null);
      setCsvText("");
      setFileName(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-6 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Import users (CSV)
              </h1>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                Bulk-create accounts with unique temporary passwords required to change on first
                sign-in.
              </p>
            </div>
          </div>
          <Button variant="secondary" onClick={downloadTemplate}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download template</span>
          </Button>
        </div>

        {/* 3-Step Indicator */}
        <ol className="grid gap-3 px-6 py-4 text-xs sm:grid-cols-3">
          {[
            { num: 1, title: "Upload or paste CSV", desc: "Add your user list" },
            { num: 2, title: "Validate & preview", desc: "Review errors before import" },
            { num: 3, title: "Confirm & export", desc: "Download temporary passwords" },
          ].map((s) => {
            const active = currentStep === s.num;
            const done = currentStep > s.num;
            return (
              <li
                key={s.num}
                className={`flex items-center gap-3 rounded-[8px] border px-3.5 py-2.5 ${
                  active
                    ? "border-[var(--brand-primary)]/40 bg-[var(--brand-primary-soft)]/50"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                    done
                      ? "bg-[var(--status-success)] text-white"
                      : active
                        ? "bg-[var(--brand-primary)] text-white"
                        : "bg-[var(--bg-muted)] text-[var(--text-muted)]"
                  }`}
                >
                  {done ? "✓" : s.num}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">{s.title}</p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">{s.desc}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Upload & Paste Panel */}
      <section className="space-y-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        {/* Dropzone */}
        <section
          aria-label="CSV file upload dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFileChange(e.dataTransfer.files?.[0] ?? null);
          }}
          className={`rounded-[10px] border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)]/40"
              : "border-[var(--border-strong)] bg-[var(--bg-muted)]/40"
          }`}
        >
          <input
            ref={fileInputRef}
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
          <FileSpreadsheet
            className="mx-auto h-8 w-8 text-[var(--brand-primary)]"
            aria-hidden="true"
          />
          {fileName ? (
            <div className="mt-2.5 flex items-center justify-center gap-2">
              <span className="rounded-full bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]">
                {fileName}
              </span>
              <button
                type="button"
                onClick={clearInput}
                aria-label="Remove selected file"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--status-danger)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                Drag &amp; drop a CSV file here
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">or</p>
            </>
          )}
          <div className="mt-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{fileName ? "Choose another file" : "Browse CSV file"}</span>
            </Button>
          </div>
        </section>

        {/* Paste Area */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="csv-text"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
            >
              Or paste CSV rows
            </label>
            {csvText.trim() ? (
              <button
                type="button"
                onClick={clearInput}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-danger)] hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>
          <textarea
            id="csv-text"
            rows={6}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
            }}
            placeholder="fullName,role,studentId,employeeId,email,departmentCode"
            className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        {/* Column Guide */}
        <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3.5 py-2.5 text-[11px]">
          <span className="font-semibold text-[var(--text-secondary)]">Columns:</span>
          {COLUMNS.map((c) => (
            <span
              key={c.name}
              title={c.note}
              className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
            >
              {c.name}
            </span>
          ))}
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button onClick={runPreview} disabled={busy || !csvText.trim()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? "Validating..." : "Validate & preview"}</span>
          </Button>
          {preview && preview.invalidCount === 0 && preview.validCount > 0 ? (
            <Button onClick={runCommit} disabled={busy}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Confirm import ({preview.validCount} users)</span>
            </Button>
          ) : null}
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Validation Preview */}
      {preview ? (
        <section className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Validation preview
            </h2>
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">Total: {preview.totalRows}</Badge>
              <Badge tone="success">Valid: {preview.validCount}</Badge>
              <Badge tone={preview.invalidCount > 0 ? "danger" : "neutral"}>
                Errors: {preview.invalidCount}
              </Badge>
            </div>
          </div>

          <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)]">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2.5 pl-4 pr-3">Row</th>
                  <th className="py-2.5 pr-3">Name</th>
                  <th className="py-2.5 pr-3">Role</th>
                  <th className="py-2.5 pr-3">Dept</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-4">Issues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {preview.rows.map((r) => (
                  <tr
                    key={r.rowNumber}
                    className={r.valid ? "" : "bg-[var(--status-danger-bg)]/40"}
                  >
                    <td className="py-2.5 pl-4 pr-3 tabular-nums text-[var(--text-muted)]">
                      {r.rowNumber}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                      {r.fullName}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--text-secondary)]">{r.role}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                      {r.departmentCode || "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={r.valid ? "success" : "danger"}>
                        {r.valid ? "Valid" : "Error"}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[var(--status-danger)]">
                      {r.errors.join("; ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Imported Credentials */}
      {credentials ? (
        <section className="overflow-hidden rounded-[12px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--status-success)]/20 px-6 py-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--status-success)]">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Imported {credentials.length} user(s) successfully</span>
            </div>
            <Button size="sm" variant="secondary" onClick={downloadCredentials}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download temporary passwords</span>
            </Button>
          </div>
          <div className="space-y-3 p-6">
            <p className="text-xs text-[var(--text-secondary)]">
              These unique temporary passwords are shown once. Distribute them securely — users must
              change them on first sign-in.
            </p>
            <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-muted)]">
                    <th className="px-3.5 py-2.5 font-semibold uppercase tracking-wide">Name</th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase tracking-wide">
                      ID / Email
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase tracking-wide">
                      Temporary Password
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {credentials.map((c) => (
                    <tr key={`${c.fullName}-${c.temporaryPassword}`}>
                      <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                        {c.fullName}
                      </td>
                      <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                        {c.studentId ?? c.email ?? "—"}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-[var(--brand-primary)]">
                        {c.temporaryPassword}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
