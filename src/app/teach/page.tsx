import { BookOpen } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function InstructorDashboardPage() {
  const session = await requirePageRole(["INSTRUCTOR"]);
  const assignments = await db.teachingAssignment.findMany({
    where: { instructorId: session.user.id },
    select: {
      id: true,
      section: {
        select: {
          code: true,
          name: true,
          course: {
            select: { code: true, title: true, department: { select: { colorHex: true } } },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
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
      breadcrumbs={[{ label: "Instructor" }, { label: "My courses" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Instructor dashboard</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Assigned courses and sections for your account.
        </p>

        {assignments.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
            <BookOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
              No courses assigned yet
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Once an administrator assigns you to a course section, it will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {assignments.map((a) => (
              <div
                key={a.id}
                className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <div
                  className="h-2 w-full"
                  style={{ backgroundColor: a.section.course.department.colorHex }}
                />
                <div className="p-4">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {a.section.course.code} &middot; {a.section.code}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {a.section.course.title}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
