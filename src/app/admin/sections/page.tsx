import { SectionRosterPanel } from "@/components/admin/section-roster-panel";
import { CreateSectionForm } from "@/components/admin/simple-crud-managers";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminSectionsPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  const deptWhere =
    session.user.role === "DEPT_HEAD"
      ? { departmentId: session.user.departmentId ?? "00000000-0000-0000-0000-000000000000" }
      : {};

  const [courses, terms, sections] = await Promise.all([
    db.course.findMany({
      where: { archivedAt: null, ...deptWhere },
      orderBy: { code: "asc" },
      select: { id: true, code: true, title: true },
    }),
    db.term.findMany({
      where: { archivedAt: null },
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      select: { id: true, code: true, name: true },
    }),
    db.section.findMany({
      where: {
        archivedAt: null,
        ...(session.user.role === "DEPT_HEAD" ? { course: deptWhere } : {}),
      },
      orderBy: [{ course: { code: "asc" } }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        course: { select: { code: true, title: true } },
        term: { select: { code: true } },
        _count: { select: { enrollments: true } },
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
        { label: "Sections" },
      ]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Sections</h1>
        <CreateSectionForm courses={courses} terms={terms} />
        <SectionRosterPanel
          sections={sections.map((s) => ({
            id: s.id,
            label: `${s.course.code} — ${s.code} (${s.term.code})`,
          }))}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="py-2 pr-4">Course</th>
                <th className="py-2 pr-4">Term</th>
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2">Students</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {sections.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 pr-4 font-medium">
                    {s.course.code} — {s.course.title}
                  </td>
                  <td className="py-2.5 pr-4 text-xs">{s.term.code}</td>
                  <td className="py-2.5 pr-4 font-mono text-xs">{s.code}</td>
                  <td className="py-2.5 pr-4">{s.name}</td>
                  <td className="py-2.5 tabular-nums">{s._count.enrollments}</td>
                </tr>
              ))}
              {sections.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[var(--text-muted)]">
                    No sections added yet.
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
