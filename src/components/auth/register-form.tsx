"use client";

import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getStructureLabels } from "@/lib/academic-structure";
import type { RegistrationProgramOption } from "@/lib/auth/settings";

export function RegisterForm({ programs }: { programs: RegistrationProgramOption[] }) {
  const [fullName, setFullName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [email, setEmail] = useState("");
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [levelId, setLevelId] = useState(programs[0]?.levels[0]?.id ?? "");
  const [termId, setTermId] = useState(() => {
    const firstTerms = programs[0]?.terms ?? [];
    return firstTerms.find((t) => t.isCurrent)?.id ?? firstTerms[0]?.id ?? "";
  });
  const [sectionId, setSectionId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === programId) ?? programs[0] ?? null,
    [programs, programId],
  );

  const labels = useMemo(
    () => getStructureLabels(selectedProgram?.divisionCode),
    [selectedProgram?.divisionCode],
  );

  const availableSections = useMemo(() => {
    if (!selectedProgram) return [];
    return selectedProgram.sections.filter((section) => {
      if (termId && section.termId !== termId) return false;
      if (levelId && section.levelId && section.levelId !== levelId) return false;
      return true;
    });
  }, [selectedProgram, termId, levelId]);

  function handleProgramChange(nextProgramId: string) {
    setProgramId(nextProgramId);
    const nextProgram = programs.find((p) => p.id === nextProgramId);
    setLevelId(nextProgram?.levels[0]?.id ?? "");
    const nextTerms = nextProgram?.terms ?? [];
    setTermId(nextTerms.find((t) => t.isCurrent)?.id ?? nextTerms[0]?.id ?? "");
    setSectionId("");
  }

  function handleLevelChange(nextLevelId: string) {
    setLevelId(nextLevelId);
    setSectionId("");
  }

  function handleTermChange(nextTermId: string) {
    setTermId(nextTermId);
    setSectionId("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProgram) {
      setError("Select an available academic program.");
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          studentId,
          email: email || undefined,
          programId: selectedProgram.id,
          departmentId: selectedProgram.departmentId,
          levelId: levelId || undefined,
          termId: termId || undefined,
          sectionId: sectionId || undefined,
          password,
          confirmPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Unable to submit registration.");
        return;
      }
      setSuccessMessage(
        data.message ?? "Registration submitted. An administrator must approve your account.",
      );
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (successMessage) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
        <Link
          href="/login"
          className="inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="reg-name" className="block text-sm font-medium text-[var(--text-primary)]">
          Full name
        </label>
        <Input
          id="reg-name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reg-student-id"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Student ID
        </label>
        <Input
          id="reg-student-id"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="reg-email" className="block text-sm font-medium text-[var(--text-primary)]">
          Email (optional)
        </label>
        <Input
          id="reg-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reg-program"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Program
        </label>
        <select
          id="reg-program"
          value={programId}
          onChange={(e) => handleProgramChange(e.target.value)}
          required
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
        >
          {programs.map((program) => {
            const contextParts = [program.campusName, program.divisionName].filter(Boolean);
            const label =
              contextParts.length > 0
                ? `${program.name} — ${contextParts.join(" · ")}`
                : program.name;
            return (
              <option key={program.id} value={program.id}>
                {label}
              </option>
            );
          })}
        </select>
      </div>

      {selectedProgram ? (
        <dl className="grid grid-cols-1 gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/45 p-3 text-xs sm:grid-cols-2">
          {selectedProgram.campusName ? (
            <div>
              <dt className="text-[var(--text-muted)]">Campus</dt>
              <dd className="font-medium text-[var(--text-primary)]">
                {selectedProgram.campusName}
              </dd>
            </div>
          ) : null}
          {selectedProgram.divisionName ? (
            <div>
              <dt className="text-[var(--text-muted)]">Academic Structure</dt>
              <dd className="font-medium text-[var(--text-primary)]">
                {selectedProgram.divisionName}
              </dd>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <dt className="text-[var(--text-muted)]">Department</dt>
            <dd className="font-medium text-[var(--text-primary)]">
              {selectedProgram.departmentName}
            </dd>
          </div>
        </dl>
      ) : null}

      {selectedProgram && selectedProgram.levels.length > 0 ? (
        <div className="space-y-1.5">
          <label
            htmlFor="reg-level"
            className="block text-sm font-medium text-[var(--text-primary)]"
          >
            {labels.levelLabel}
          </label>
          <select
            id="reg-level"
            value={levelId}
            onChange={(e) => handleLevelChange(e.target.value)}
            required
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            {selectedProgram.levels.map((level) => (
              <option key={level.id} value={level.id}>
                {level.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {selectedProgram && selectedProgram.terms.length > 0 ? (
        <div className="space-y-1.5">
          <label
            htmlFor="reg-term"
            className="block text-sm font-medium text-[var(--text-primary)]"
          >
            {labels.termLabel}
          </label>
          <select
            id="reg-term"
            value={termId}
            onChange={(e) => handleTermChange(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">Select {labels.termLabel.toLowerCase()} (optional)</option>
            {selectedProgram.terms.map((term) => (
              <option key={term.id} value={term.id}>
                {term.name}
                {term.isCurrent ? " (Current)" : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {availableSections.length > 0 ? (
        <div className="space-y-1.5">
          <label
            htmlFor="reg-section"
            className="block text-sm font-medium text-[var(--text-primary)]"
          >
            Section (optional)
          </label>
          <select
            id="reg-section"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">Assign later</option>
            {availableSections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.courseCode} — {section.name} ({section.code})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="reg-password"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Password
        </label>
        <Input
          id="reg-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="reg-confirm"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Confirm password
        </label>
        <Input
          id="reg-confirm"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          autoComplete="new-password"
        />
      </div>

      <Button type="submit" className="w-full" disabled={submitting}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? "Submitting..." : "Request student account"}</span>
      </Button>

      <p className="text-center text-sm">
        <Link
          href="/login"
          className="text-[var(--brand-primary)] hover:underline underline-offset-4"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
