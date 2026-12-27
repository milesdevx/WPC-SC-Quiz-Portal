import { CreateTermForm } from "@/components/admin/simple-crud-managers";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminTermsPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const terms = await db.term.findMany({
    where: { archivedAt: null },
    orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
    select: {
      id: true,
      code: true,
      name: true,
      startDate: true,
      endDate: true,
      isCurrent: true,
      _count: { select: { sections: true } },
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
      breadcrumbs={[{ label: "Administration", href: "/admin" }, { label: "Terms" }]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Academic terms</h1>
        <CreateTermForm />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Dates</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Sections</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {terms.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-4 font-mono text-xs">{t.code}</td>
                  <td className="py-2.5 pr-4 font-medium">{t.name}</td>
                  <td className="py-2.5 pr-4 text-xs tabular-nums text-[var(--text-secondary)]">
                    {t.startDate.toISOString().slice(0, 10)} →{" "}
                    {t.endDate.toISOString().slice(0, 10)}
                  </td>
                  <td className="py-2.5 pr-4">
                    {t.isCurrent ? (
                      <Badge tone="success">Current</Badge>
                    ) : (
                      <Badge tone="neutral">Inactive</Badge>
                    )}
                  </td>
                  <td className="py-2.5 tabular-nums">{t._count.sections}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
