import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Download,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { computeSummaryStats } from "@/lib/grading-engine";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function QuizResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR", "DEPT_HEAD"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { code: true, title: true, departmentId: true } },
      results: {
        orderBy: { percentage: "desc" },
        include: { student: { select: { fullName: true, studentId: true } } },
      },
    },
  });
  if (!quiz) notFound();

  if (session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) redirect("/forbidden");
  } else if (!getDeptHeadDepartmentIds(session.user).includes(quiz.course.departmentId)) {
    redirect("/forbidden");
  }

  const scores = quiz.results.map((r) => Number(r.percentage));
  const passCount = quiz.results.filter((r) => r.passed).length;
  const stats = computeSummaryStats(scores, passCount);

  const kpis = [
    {
      label: "Graded",
      value: stats.count,
      icon: Users,
      tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
    {
      label: "Average",
      value: `${stats.average}%`,
      icon: TrendingUp,
      tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
    {
      label: "Highest",
      value: `${stats.highest}%`,
      icon: ArrowUp,
      tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
    {
      label: "Lowest",
      value: `${stats.lowest}%`,
      icon: ArrowDown,
      tone: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    },
    {
      label: "Pass rate",
      value: `${stats.passRate}%`,
      icon: CheckCircle2,
      tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
  ];

  return (
    <AppShell
      user={{
        id: session.user.id,
        fullName: session.user.fullName,
        role: session.user.role,
        roleLabel: roleLabel(session.user.role),
        email: session.user.email,
        studentId: session.user.studentId,
      }}
      breadcrumbs={[
        {
          label: session.user.role === "DEPT_HEAD" ? "Department Head" : "Instructor",
          href: session.user.role === "DEPT_HEAD" ? "/head" : "/teach",
        },
        { label: quiz.title, href: `/teach/quizzes/${quiz.id}/preview` },
        { label: "Results" },
      ]}
    >
      <div className="space-y-6">
        {/* Header & KPIs */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                    {quiz.course.code}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">{quiz.course.title}</span>
                </div>
                <h1 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">
                  Results &amp; report: {quiz.title}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <a
                href={`/api/v1/reports/quizzes/${quiz.id}/export?format=csv`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>CSV</span>
              </a>
              <a
                href={`/api/v1/reports/quizzes/${quiz.id}/export?format=xlsx`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-3.5 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-95"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Excel</span>
              </a>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {kpis.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] ${item.tone}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                      {item.label}
                    </dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {item.value}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </section>

        {/* Gradebook Table */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Gradebook</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Sorted by percentage (highest to lowest).
              </p>
            </div>
            <Badge tone="neutral">{quiz.results.length} student(s)</Badge>
          </div>

          {quiz.results.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)]/40 px-4 py-12 text-center">
              <BarChart3 className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No graded results yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Run auto-grade or mark submissions from the Grading page.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[10px] border border-[var(--border-subtle)]">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead className="sticky top-0 bg-[var(--bg-muted)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-3 pl-4 pr-3">Student</th>
                    <th className="py-3 pr-3">Score</th>
                    <th className="py-3 pr-3">Percentage</th>
                    <th className="py-3 pr-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {quiz.results.map((r) => {
                    const pct = Math.min(100, Math.max(0, Number(r.percentage)));
                    const initials =
                      r.student.fullName
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0] ?? "")
                        .join("")
                        .toUpperCase() || "S";
                    return (
                      <tr key={r.id} className="transition-colors hover:bg-[var(--bg-muted)]/35">
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-[11px] font-semibold text-[var(--brand-primary)]">
                              {initials}
                            </span>
                            <div>
                              <p className="font-medium text-[var(--text-primary)]">
                                {r.student.fullName}
                              </p>
                              <p className="font-mono text-xs text-[var(--text-muted)]">
                                {r.student.studentId ?? "—"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-medium tabular-nums text-[var(--text-primary)]">
                          {r.totalScore.toString()} / {r.maxScore.toString()}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex max-w-[180px] items-center gap-2.5">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  r.passed
                                    ? "bg-[var(--status-success)]"
                                    : "bg-[var(--status-danger)]",
                                )}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="w-12 text-right text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                              {r.percentage.toString()}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-right">
                          <Badge
                            tone={r.passed ? "success" : "danger"}
                            icon={
                              r.passed ? (
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              )
                            }
                          >
                            {r.passed ? "Passed" : "Did not pass"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
