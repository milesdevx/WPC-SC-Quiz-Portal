import { ArchiveButton, CreateCourseForm } from "@/components/admin/simple-crud-managers";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminCoursesPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  const deptFilter =
    session.user.role === "DEPT_HEAD"
      ? session.user.departmentId
        ? { id: session.user.departmentId }
        : { id: "00000000-0000-0000-0000-000000000000" }
      : {};

  const [departments, courses] = await Promise.all([
    db.department.findMany({
      where: { archivedAt: null, ...deptFilter },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    db.course.findMany({
      where: {
        archivedAt: null,
        ...(session.user.role === "DEPT_HEAD"
          ? { departmentId: session.user.departmentId ?? "00000000-0000-0000-0000-000000000000" }
          : {}),
      },
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        title: true,
        creditHours: true,
        department: { select: { code: true, name: true } },
        _count: { select: { sections: true } },
      },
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
      breadcrumbs={[
        {
          label: session.user.role === "DEPT_HEAD" ? "Department Head" : "Administration",
          href: session.user.role === "DEPT_HEAD" ? "/head" : "/admin",
        },
        { label: "Courses" },
      ]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Courses</h1>
        <CreateCourseForm departments={departments} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Title</th>
                <th className="py-2 pr-4">Department</th>
                <th className="py-2 pr-4">Sections</th>
                <th className="py-2 text-right">Archive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {courses.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 pr-4 font-mono text-xs">{c.code}</td>
                  <td className="py-2.5 pr-4 font-medium">{c.title}</td>
                  <td className="py-2.5 pr-4 text-[var(--text-secondary)]">{c.department.code}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{c._count.sections}</td>
                  <td className="py-2.5 text-right">
                    <ArchiveButton
                      endpoint={`/api/v1/courses/${c.id}`}
                      label={`Archive ${c.title}`}
                    />
                  </td>
                </tr>
              ))}
              {courses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[var(--text-muted)]">
                    No courses added yet.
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
