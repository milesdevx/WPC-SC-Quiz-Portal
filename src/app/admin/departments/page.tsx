import { ArchiveButton, CreateDepartmentForm } from "@/components/admin/simple-crud-managers";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminDepartmentsPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const departments = await db.department.findMany({
    where: { archivedAt: null },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      colorHex: true,
      _count: { select: { courses: true, programs: true, users: true } },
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
      breadcrumbs={[{ label: "Administration", href: "/admin" }, { label: "Departments" }]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Departments</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {departments.length} active department{departments.length === 1 ? "" : "s"}
          </p>
        </div>

        <CreateDepartmentForm />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Courses</th>
                <th className="py-2 pr-4">Users</th>
                <th className="py-2 text-right">Archive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {departments.map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 pr-4 font-mono text-xs">{d.code}</td>
                  <td className="py-2.5 pr-4">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span
                        className="inline-block h-3 w-3 rounded-full"
                        style={{ backgroundColor: d.colorHex }}
                      />
                      {d.name}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">{d._count.courses}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{d._count.users}</td>
                  <td className="py-2.5 text-right">
                    <ArchiveButton
                      endpoint={`/api/v1/departments/${d.id}`}
                      label={`Archive ${d.name}`}
                    />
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
