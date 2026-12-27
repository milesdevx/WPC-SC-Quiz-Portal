import { IssueResetCodeForm } from "@/components/admin/issue-reset-code-form";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const [userCount, pendingCount, deptCount, courseCount, termCount] = await Promise.all([
    db.user.count({ where: { archivedAt: null } }),
    db.user.count({ where: { status: "PENDING_APPROVAL", archivedAt: null } }),
    db.department.count({ where: { archivedAt: null } }),
    db.course.count({ where: { archivedAt: null } }),
    db.term.count({ where: { archivedAt: null } }),
  ]);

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
      breadcrumbs={[{ label: "Administration" }, { label: "Dashboard" }]}
    >
      <div className="space-y-6">
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Administration dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live counts from PostgreSQL. User, course, section, and import screens arrive in Phase
            3.
          </p>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Users</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {userCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Pending approval</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {pendingCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Departments</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {deptCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Courses</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {courseCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Terms</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {termCount}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Issue password reset code
          </h2>
          <p className="mt-1 mb-4 text-sm text-[var(--text-secondary)]">
            Generate a one-time 30-minute reset code for a user who forgot their password.
          </p>
          <IssueResetCodeForm />
        </section>
      </div>
    </AppShell>
  );
}
