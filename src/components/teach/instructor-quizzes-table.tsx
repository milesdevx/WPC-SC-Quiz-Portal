"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export interface InstructorQuizRow {
  id: string;
  title: string;
  status: string;
  courseCode: string;
  attemptCount: number;
  lastComment: string | null;
}

const STATUS_BADGE: Record<
  string,
  { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }
> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SUBMITTED: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  REJECTED: { label: "Rejected", tone: "danger" },
  PUBLISHED: { label: "Published", tone: "success" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

const FILTER_TABS = [
  { id: "ALL", label: "All" },
  { id: "SUBMITTED", label: "Awaiting approval" },
  { id: "PUBLISHED", label: "Published" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
  { id: "DRAFT", label: "Draft" },
] as const;

export function InstructorQuizzesTable({ quizzes }: { quizzes: InstructorQuizRow[] }) {
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quizzes.filter((quiz) => {
      if (statusFilter !== "ALL" && quiz.status !== statusFilter) return false;
      if (q) {
        return quiz.title.toLowerCase().includes(q) || quiz.courseCode.toLowerCase().includes(q);
      }
      return true;
    });
  }, [quizzes, statusFilter, query]);

  if (quizzes.length === 0) {
    return (
      <p className="mt-4 rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
        No quizzes created yet. Click <strong>New quiz</strong> to get started.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap gap-1.5 border-0 p-0" aria-label="Filter quizzes">
          {FILTER_TABS.map((tab) => {
            const count =
              tab.id === "ALL" ? quizzes.length : quizzes.filter((q) => q.status === tab.id).length;
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </fieldset>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search quiz or course…"
            className="pl-9"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)]">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="py-2.5 pl-4 pr-3">Quiz</th>
              <th className="py-2.5 pr-3">Course</th>
              <th className="py-2.5 pr-3">Attempts</th>
              <th className="py-2.5 pr-3">Approval Status</th>
              <th className="py-2.5 pr-3">Latest Comment</th>
              <th className="py-2.5 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {filtered.map((q) => {
              const badge = STATUS_BADGE[q.status] ?? { label: q.status, tone: "neutral" as const };
              return (
                <tr key={q.id} className="transition-colors hover:bg-[var(--bg-muted)]/50">
                  <td className="py-3 pl-4 pr-3 font-medium text-[var(--text-primary)]">
                    <Link
                      href={`/teach/quizzes/${q.id}/preview`}
                      className="hover:text-[var(--brand-primary)] hover:underline"
                    >
                      {q.title}
                    </Link>
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                    {q.courseCode}
                  </td>
                  <td className="py-3 pr-3 text-xs tabular-nums text-[var(--text-secondary)]">
                    {q.attemptCount}
                  </td>
                  <td className="py-3 pr-3">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </td>
                  <td className="max-w-[220px] truncate py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {q.lastComment ? q.lastComment : "—"}
                  </td>
                  <td className="py-3 pr-4 text-right text-xs">
                    <div className="inline-flex items-center gap-2.5 font-medium text-[var(--brand-primary)]">
                      <Link href={`/teach/quizzes/${q.id}/edit`} className="hover:underline">
                        Edit
                      </Link>
                      {q.status === "PUBLISHED" || q.status === "CLOSED" ? (
                        <>
                          <Link href={`/teach/quizzes/${q.id}/monitor`} className="hover:underline">
                            Monitor
                          </Link>
                          <Link href={`/teach/quizzes/${q.id}/grading`} className="hover:underline">
                            Grading
                          </Link>
                          <Link href={`/teach/quizzes/${q.id}/results`} className="hover:underline">
                            Results
                          </Link>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-sm text-[var(--text-muted)]">
                  No quizzes match your filter.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
