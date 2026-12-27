"use client";

import { AlertCircle, CheckCircle2, Download, Upload } from "lucide-react";
import { useState } from "react";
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

export function CsvImportClient() {
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState<{
    totalRows: number;
    validCount: number;
    invalidCount: number;
    rows: PreviewRow[];
  } | null>(null);
  const [credentials, setCredentials] = useState<CredentialRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    setCsvText(text);
    setPreview(null);
    setCredentials(null);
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
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Import users (CSV)</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Every imported user receives a unique temporary password and must change it on first
            sign-in.
          </p>
        </div>
        <Button variant="secondary" onClick={downloadTemplate}>
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download template</span>
        </Button>
      </div>

      <div className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
        <label htmlFor="csv-file" className="block text-sm font-medium text-[var(--text-primary)]">
          Upload CSV file
        </label>
        <input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
          className="block text-sm text-[var(--text-secondary)]"
        />

        <label htmlFor="csv-text" className="block text-sm font-medium text-[var(--text-primary)]">
          Or paste CSV rows
        </label>
        <textarea
          id="csv-text"
          rows={6}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setPreview(null);
          }}
          placeholder="fullName,role,studentId,employeeId,email,departmentCode"
          className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--text-primary)]"
        />

        <div className="flex flex-wrap gap-2">
          <Button onClick={runPreview} disabled={busy || !csvText.trim()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? "Validating..." : "Validate & preview"}</span>
          </Button>
          {preview && preview.invalidCount === 0 && preview.validCount > 0 ? (
            <Button onClick={runCommit} disabled={busy}>
              Confirm import ({preview.validCount} users)
            </Button>
          ) : null}
        </div>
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

      {preview ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-sm">
            <Badge tone="neutral">Total: {preview.totalRows}</Badge>
            <Badge tone="success">Valid: {preview.validCount}</Badge>
            <Badge tone={preview.invalidCount > 0 ? "danger" : "neutral"}>
              Invalid: {preview.invalidCount}
            </Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Row</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Dept</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Issues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="py-2 pr-3 tabular-nums">{r.rowNumber}</td>
                    <td className="py-2 pr-3">{r.fullName}</td>
                    <td className="py-2 pr-3 text-xs">{r.role}</td>
                    <td className="py-2 pr-3 text-xs">{r.departmentCode}</td>
                    <td className="py-2 pr-3">
                      <Badge tone={r.valid ? "success" : "danger"}>
                        {r.valid ? "Valid" : "Error"}
                      </Badge>
                    </td>
                    <td className="py-2 text-xs text-[var(--status-danger)]">
                      {r.errors.join("; ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {credentials ? (
        <div className="space-y-4 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--status-success)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Imported {credentials.length} user(s) successfully</span>
            </div>
            <Button size="sm" variant="secondary" onClick={downloadCredentials}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download temporary passwords</span>
            </Button>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            These unique temporary passwords are shown once. Distribute them securely — users must
            change them on first sign-in.
          </p>
          <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="p-2">Name</th>
                  <th className="p-2">ID / Email</th>
                  <th className="p-2">Temporary Password</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {credentials.map((c) => (
                  <tr key={`${c.fullName}-${c.temporaryPassword}`}>
                    <td className="p-2 font-medium">{c.fullName}</td>
                    <td className="p-2">{c.studentId ?? c.email}</td>
                    <td className="p-2 font-mono font-semibold text-[var(--brand-primary)]">
                      {c.temporaryPassword}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
