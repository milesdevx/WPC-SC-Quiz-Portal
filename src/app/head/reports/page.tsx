import { ArrowRight, Award, BarChart3, CheckCircle2, FileText } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HeadReportsPage() {
  const session = await requirePageRole(["DEPT_HEAD"]);
  const deptIds = getDeptHeadDepartmentIds(session.user);
  const quizzes =
    deptIds.length > 0
      ? await db.quiz.findMany({
          where: { course: { departmentId: { in: deptIds } }, archivedAt: null },
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            title: true,
            status: true,
            course: { select: { code: true, title: true } },
            results: { select: { percentage: true, passed: true } },
          },
        })
      : [];

  const allResults = quizzes.flatMap((q) => q.results);
  const totalGraded = allResults.length;
  const overallAvg =
    totalGraded > 0
      ? (allResults.reduce((sum, r) => sum + Number(r.percentage), 0) / totalGraded).toFixed(1)
      : "—";
  const overallPassRate =
    totalGraded > 0
      ? `${Math.round((allResults.filter((r) => r.passed).length / totalGraded) * 100)}%`
      : "—";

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
      breadcrumbs={[{ label: "Department Head", href: "/head" }, { label: "Reports" }]}
    >
      <div className="space-y-6">
        {/* Header & KPI Summary */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Department reports
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Performance overview across quizzes in your assigned department(s).
              </p>
            </div>
          </div>

          <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Total quizzes</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {quizzes.length}
                </dd>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bg-surface)] text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Graded results</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {totalGraded}
                </dd>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Average score</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {overallAvg === "—" ? "—" : `${overallAvg}%`}
                </dd>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bg-surface)] text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Pass rate</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-success)]">
                  {overallPassRate}
                </dd>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--status-success-bg)] text-[var(--status-success)]">
                <Award className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          </dl>
        </section>

        {/* Reports Table */}
        <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-3 pl-5 pr-4">Quiz</th>
                  <th className="py-3 pr-4">Course</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Graded</th>
                  <th className="py-3 pr-4">Avg %</th>
                  <th className="py-3 pr-4">Pass %</th>
                  <th className="py-3 pr-5 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {quizzes.map((q) => {
                  const count = q.results.length;
                  const avg =
                    count > 0
                      ? `${(q.results.reduce((sum, r) => sum + Number(r.percentage), 0) / count).toFixed(1)}%`
                      : "—";
                  const passRate =
                    count > 0
                      ? `${Math.round((q.results.filter((r) => r.passed).length / count) * 100)}%`
                      : "—";
                  return (
                    <tr key={q.id} className="transition-colors hover:bg-[var(--bg-muted)]/40">
                      <td className="py-3 pl-5 pr-4 font-semibold text-[var(--text-primary)]">
                        {q.title}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-xs font-medium text-[var(--brand-primary)]">
                          {q.course.code}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          tone={
                            q.status === "PUBLISHED"
                              ? "success"
                              : q.status === "SUBMITTED"
                                ? "warning"
                                : q.status === "REJECTED"
                                  ? "danger"
                                  : "neutral"
                          }
                        >
                          {q.status}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 tabular-nums">{count}</td>
                      <td className="py-3 pr-4 font-medium tabular-nums">{avg}</td>
                      <td className="py-3 pr-4 font-medium tabular-nums text-[var(--status-success)]">
                        {passRate}
                      </td>
                      <td className="py-3 pr-5 text-right">
                        <Link
                          href={`/teach/quizzes/${q.id}/results`}
                          className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--brand-primary)] hover:bg-[var(--brand-primary-soft)]"
                        >
                          <span>View report</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {quizzes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[var(--text-muted)]">
                      No quizzes in your department yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
