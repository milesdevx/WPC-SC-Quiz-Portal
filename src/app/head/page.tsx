import { CheckSquare } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HeadDashboardPage() {
  const session = await requirePageRole(["DEPT_HEAD"]);
  const deptIds = getDeptHeadDepartmentIds(session.user);

  const departments =
    deptIds.length > 0
      ? await db.department.findMany({
          where: { id: { in: deptIds }, archivedAt: null },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        })
      : [];

  const activeDeptIds = departments.map((d) => d.id);

  const [courseCount, pendingQuizzes] =
    activeDeptIds.length > 0
      ? await Promise.all([
          db.course.count({ where: { departmentId: { in: activeDeptIds }, archivedAt: null } }),
          db.quiz.count({
            where: {
              course: { departmentId: { in: activeDeptIds } },
              status: "SUBMITTED",
              archivedAt: null,
            },
          }),
        ])
      : [0, 0];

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
      breadcrumbs={[{ label: "Department Head" }, { label: "Dashboard" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Department head dashboard
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {departments.length > 0
            ? departments.map((d) => d.name).join(" · ")
            : "No department assigned yet."}
        </p>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Department courses</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {courseCount}
            </dd>
          </div>
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
            <dt className="text-xs font-medium text-[var(--text-muted)]">
              Quizzes awaiting approval
            </dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {pendingQuizzes}
            </dd>
          </div>
        </dl>

        {pendingQuizzes === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-10 text-center">
            <CheckSquare className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
              No quizzes awaiting approval
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Submitted quizzes from your assigned department(s) will appear in{" "}
              <Link href="/head/approvals" className="text-[var(--brand-primary)] hover:underline">
                Approvals
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <Link
              href="/head/approvals"
              className="inline-flex h-10 items-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:opacity-95"
            >
              Review {pendingQuizzes} pending quiz{pendingQuizzes === 1 ? "" : "zes"}
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  );
}
