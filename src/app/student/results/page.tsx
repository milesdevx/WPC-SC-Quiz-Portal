import { AppShell } from "@/components/layout/app-shell";
import { AppealForm } from "@/components/student/appeal-form";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function StudentResultsPage() {
  const session = await requirePageRole(["STUDENT"]);
  // Strictly show ONLY released results to students.
  const results = await db.result.findMany({
    where: { studentId: session.user.id, releasedAt: { not: null } },
    orderBy: { releasedAt: "desc" },
    select: {
      id: true,
      totalScore: true,
      maxScore: true,
      percentage: true,
      passed: true,
      releasedAt: true,
      quiz: {
        select: {
          title: true,
          course: { select: { code: true, title: true } },
        },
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
      breadcrumbs={[{ label: "Student", href: "/student" }, { label: "Results" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold">My released results</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Scores appear here only after your instructor releases them.
        </p>

        {results.length === 0 ? (
          <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-10 text-center text-sm text-[var(--text-muted)]">
            No results have been released yet.
          </p>
        ) : (
          <div className="space-y-3">
            {results.map((r) => (
              <div
                key={r.id}
                className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {r.quiz.course.code} — {r.quiz.course.title}
                    </p>
                    <p className="text-base font-semibold">{r.quiz.title}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold tabular-nums">
                      {r.totalScore.toString()} / {r.maxScore.toString()} ({r.percentage.toString()}
                      %)
                    </span>
                    <Badge tone={r.passed ? "success" : "danger"}>
                      {r.passed ? "Passed" : "Did not pass"}
                    </Badge>
                  </div>
                </div>
                <div className="mt-2">
                  <AppealForm resultId={r.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
