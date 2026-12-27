import { AppShell } from "@/components/layout/app-shell";
import { SelfRegistrationToggle } from "@/components/super/settings-toggle";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { isSelfRegistrationEnabled } from "@/lib/auth/settings";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function SuperSettingsPage() {
  const session = await requirePageRole(["SUPERADMIN"]);
  const [selfRegistrationEnabled, userCount, deptCount, auditCount] = await Promise.all([
    isSelfRegistrationEnabled(),
    db.user.count({ where: { archivedAt: null } }),
    db.department.count({ where: { archivedAt: null } }),
    db.auditLog.count(),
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
      breadcrumbs={[{ label: "Superadmin" }, { label: "Settings" }]}
      rightBlock={
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">System summary</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">Active users</dt>
              <dd className="font-medium tabular-nums text-[var(--text-primary)]">{userCount}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">Departments</dt>
              <dd className="font-medium tabular-nums text-[var(--text-primary)]">{deptCount}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">Audit events</dt>
              <dd className="font-medium tabular-nums text-[var(--text-primary)]">{auditCount}</dd>
            </div>
          </dl>
        </div>
      }
    >
      <div className="space-y-6">
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">System settings</h1>
          <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
            Controls visible only to the SUPERADMIN role. All changes are recorded in the audit log.
          </p>
          <SelfRegistrationToggle initialEnabled={selfRegistrationEnabled} />
        </section>
      </div>
    </AppShell>
  );
}
