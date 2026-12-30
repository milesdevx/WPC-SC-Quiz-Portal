import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { redirectIfActiveExam } from "@/lib/exam-active-guard";
import { getQuizShowAnswersMap } from "@/lib/quiz-review";

export const dynamic = "force-dynamic";

export default async function StudentResultsPage() {
  const session = await requirePageRole(["STUDENT"]);
  await redirectIfActiveExam(session.user.id);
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
          id: true,
          title: true,
          course: { select: { code: true, title: true } },
        },
      },
    },
  });

  const showAnswersMap = await getQuizShowAnswersMap(
    db,
    results.map((r) => r.quiz.id),
  );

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
            {results.map((r) => {
              const canViewAnswers = showAnswersMap.get(r.quiz.id) === true;
              return (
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
                        {r.totalScore.toString()} / {r.maxScore.toString()} (
                        {r.percentage.toString()}%)
                      </span>
                      <Badge tone={r.passed ? "success" : "danger"}>
                        {r.passed ? "Passed" : "Did not pass"}
                      </Badge>
                    </div>
                  </div>
                  {canViewAnswers ? (
                    <div className="mt-3 flex items-center justify-end border-t border-[var(--border-subtle)] pt-3">
                      <Link
                        href={`/student/results/${r.id}`}
                        className="inline-flex h-8 items-center rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--brand-primary)] hover:bg-[var(--brand-primary-soft)]"
                      >
                        View exam &amp; answers
                      </Link>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
