import { BookOpen } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const session = await requirePageRole(["STUDENT"]);
  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id },
    select: {
      id: true,
      section: {
        select: {
          code: true,
          course: {
            select: {
              code: true,
              title: true,
              department: { select: { name: true, colorHex: true } },
            },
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
      breadcrumbs={[{ label: "Student" }, { label: "Dashboard" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">My courses</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Enrolled courses and assigned quizzes appear here.
        </p>

        {enrollments.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
            <BookOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
              No enrolled courses yet
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Ask your department administrator to enroll you in a course section.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {enrollments.map((e) => (
              <div
                key={e.id}
                className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <div
                  className="h-2 w-full"
                  style={{ backgroundColor: e.section.course.department.colorHex }}
                />
                <div className="p-4">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {e.section.course.code} &middot; {e.section.code}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {e.section.course.title}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {e.section.course.department.name}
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
