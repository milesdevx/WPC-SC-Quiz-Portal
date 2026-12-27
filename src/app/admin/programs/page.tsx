import { CreateProgramForm } from "@/components/admin/simple-crud-managers";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminProgramsPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const [programs, departments] = await Promise.all([
    db.program.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        department: { select: { code: true, name: true } },
      },
    }),
    db.department.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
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
      breadcrumbs={[{ label: "Administration", href: "/admin" }, { label: "Programs" }]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Programs</h1>
        <CreateProgramForm departments={departments} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2">Department</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {programs.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-4 font-mono text-xs">{p.code}</td>
                  <td className="py-2.5 pr-4 font-medium">{p.name}</td>
                  <td className="py-2.5 text-[var(--text-secondary)]">
                    {p.department.name} ({p.department.code})
                  </td>
                </tr>
              ))}
              {programs.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-sm text-[var(--text-muted)]">
                    No programs added yet.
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
