import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function SuperAuditPage() {
  const session = await requirePageRole(["SUPERADMIN"]);
  const logs = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      ipAddress: true,
      createdAt: true,
      actor: {
        select: { fullName: true, email: true, role: true },
      },
    },
  });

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
      breadcrumbs={[{ label: "Superadmin", href: "/super/settings" }, { label: "Audit log" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Audit log</h1>
        <p className="mt-1 mb-4 text-sm text-[var(--text-secondary)]">
          Showing the latest {logs.length} security and administrative events.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Time</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Actor</th>
                <th className="py-2 pr-4">Entity</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                    {new Intl.DateTimeFormat("en-ET", {
                      timeZone: COLLEGE_INFO.timezone,
                      dateStyle: "short",
                      timeStyle: "medium",
                    }).format(entry.createdAt)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs text-[var(--text-primary)]">
                    {entry.action}
                  </td>
                  <td className="py-2.5 pr-4 text-[var(--text-secondary)]">
                    {entry.actor ? entry.actor.fullName : "Anonymous / System"}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                    {entry.entityType}
                  </td>
                  <td className="py-2.5 text-xs text-[var(--text-muted)] tabular-nums">
                    {entry.ipAddress ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
