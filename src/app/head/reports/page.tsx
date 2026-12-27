import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HeadReportsPage() {
  const session = await requirePageRole(["DEPT_HEAD"]);
  const quizzes = session.user.departmentId
    ? await db.quiz.findMany({
        where: { course: { departmentId: session.user.departmentId }, archivedAt: null },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
          course: { select: { code: true } },
          results: { select: { percentage: true, passed: true } },
        },
      })
    : [];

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
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold">Department reports</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Performance overview across quizzes in your department.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                <th className="py-2 pr-4">Quiz</th>
                <th className="py-2 pr-4">Course</th>
                <th className="py-2 pr-4">Graded</th>
                <th className="py-2 pr-4">Avg %</th>
                <th className="py-2">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {quizzes.map((q) => {
                const count = q.results.length;
                const avg =
                  count > 0
                    ? (q.results.reduce((sum, r) => sum + Number(r.percentage), 0) / count).toFixed(
                        1,
                      )
                    : "—";
                return (
                  <tr key={q.id}>
                    <td className="py-2.5 pr-4 font-medium">{q.title}</td>
                    <td className="py-2.5 pr-4 text-xs">{q.course.code}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{count}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{avg}</td>
                    <td className="py-2.5">
                      <Link
                        href={`/teach/quizzes/${q.id}/results`}
                        className="text-sm font-medium text-[var(--brand-primary)] hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {quizzes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[var(--text-muted)]">
                    No quizzes in your department yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
