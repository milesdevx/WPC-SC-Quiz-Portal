import { Clock } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";
import { redirectIfActiveExam } from "@/lib/exam-active-guard";

export const dynamic = "force-dynamic";

export default async function StudentQuizzesPage() {
  const session = await requirePageRole(["STUDENT"]);
  await redirectIfActiveExam(session.user.id);
  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id },
    select: { sectionId: true },
  });
  const sectionIds = enrollments.map((e) => e.sectionId);

  const quizzes =
    sectionIds.length > 0
      ? await db.quiz.findMany({
          where: {
            status: "PUBLISHED",
            archivedAt: null,
            assignments: { some: { sectionId: { in: sectionIds } } },
          },
          orderBy: { openAt: "asc" },
          select: {
            id: true,
            title: true,
            openAt: true,
            closeAt: true,
            durationMinutes: true,
            maxAttempts: true,
            course: { select: { code: true, title: true } },
            attempts: {
              where: { studentId: session.user.id },
              select: { id: true, status: true },
              orderBy: { attemptNumber: "desc" },
            },
          },
        })
      : [];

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
      breadcrumbs={[{ label: "Student", href: "/student" }, { label: "Quizzes" }]}
    >
      <div className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">My quizzes</h1>
        {quizzes.length === 0 ? (
          <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-10 text-center text-sm text-[var(--text-muted)]">
            No published quizzes are assigned to your sections right now.
          </p>
        ) : (
          <div className="space-y-3">
            {quizzes.map((q) => {
              const active = q.attempts.find((a) => a.status === "IN_PROGRESS");
              return (
                <Link
                  key={q.id}
                  href={`/student/quizzes/${q.id}`}
                  className="block rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 hover:border-[var(--brand-primary)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        {q.course.code} — {q.course.title}
                      </p>
                      <p className="text-base font-semibold text-[var(--text-primary)]">
                        {q.title}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {q.durationMinutes} min &middot; Closes{" "}
                          {new Intl.DateTimeFormat("en-ET", {
                            timeZone: COLLEGE_INFO.timezone,
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(q.closeAt)}
                        </span>
                      </p>
                    </div>
                    <Badge tone={active ? "warning" : q.attempts.length > 0 ? "success" : "info"}>
                      {active ? "In progress" : q.attempts.length > 0 ? "Submitted" : "Available"}
                    </Badge>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
