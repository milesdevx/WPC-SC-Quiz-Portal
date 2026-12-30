import { Download } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { computeSummaryStats } from "@/lib/grading-engine";
import { instructorOwnsCourse } from "@/lib/question-validation";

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
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">Results & report: {quiz.title}</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                {quiz.course.code} — {quiz.course.title}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <a
                href={`/api/v1/reports/quizzes/${quiz.id}/export?format=csv`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] px-3 text-sm font-medium hover:bg-[var(--bg-muted)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>CSV</span>
              </a>
              <a
                href={`/api/v1/reports/quizzes/${quiz.id}/export?format=xlsx`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-3 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Excel</span>
              </a>
            </div>
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs text-[var(--text-muted)]">Graded</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.count}</dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs text-[var(--text-muted)]">Average</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.average}%</dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs text-[var(--text-muted)]">Highest</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.highest}%</dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs text-[var(--text-muted)]">Lowest</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.lowest}%</dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs text-[var(--text-muted)]">Pass rate</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.passRate}%</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="mb-4 text-base font-semibold">Gradebook</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                  <th className="py-2 pr-4">Student</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Percentage</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {quiz.results.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4">
                      <p className="font-medium">{r.student.fullName}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {r.student.studentId ?? "—"}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {r.totalScore.toString()} / {r.maxScore.toString()}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">{r.percentage.toString()}%</td>
                    <td className="py-2.5">
                      <Badge tone={r.passed ? "success" : "danger"}>
                        {r.passed ? "Passed" : "Did not pass"}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {quiz.results.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-[var(--text-muted)]">
                      No graded results yet. Run auto-grade from the Grading page.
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
