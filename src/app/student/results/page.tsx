import { Award, CheckCircle2, ExternalLink, TrendingUp, XCircle } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";
import { redirectIfActiveExam } from "@/lib/exam-active-guard";
import { getQuizShowAnswersMap } from "@/lib/quiz-review";
import { cn } from "@/lib/utils";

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

  const count = results.length;
  const passedCount = results.filter((r) => r.passed).length;
  const averagePct =
    count > 0
      ? Math.round((results.reduce((sum, r) => sum + Number(r.percentage), 0) / count) * 10) / 10
      : 0;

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
      <div className="space-y-6">
        {/* Header & KPI Strip */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  My released results
                </h1>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Scores appear here only after your instructor officially releases them.
                </p>
              </div>
            </div>
          </div>

          {count > 0 ? (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                  <Award className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">Released quizzes</p>
                  <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {count}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-info-bg)] text-[var(--status-info)]">
                  <TrendingUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">Average score</p>
                  <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {averagePct}%
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-success-bg)] text-[var(--status-success)]">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">Passed</p>
                  <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {passedCount} / {count}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Results List */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          {count === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)]/40 px-4 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] shadow-xs">
                <Award className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                No results released yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
                Completed quizzes will appear here once graded and released by your instructor.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {results.map((r) => {
                const canViewAnswers = showAnswersMap.get(r.quiz.id) === true;
                const pct = Math.min(100, Math.max(0, Number(r.percentage)));
                return (
                  <article
                    key={r.id}
                    className={cn(
                      "overflow-hidden rounded-[12px] border bg-[var(--bg-surface)] transition-shadow hover:shadow-sm",
                      r.passed
                        ? "border-[var(--status-success)]/30"
                        : "border-[var(--status-danger)]/30",
                    )}
                  >
                    <div
                      className={cn(
                        "h-1 w-full",
                        r.passed ? "bg-[var(--status-success)]" : "bg-[var(--status-danger)]",
                      )}
                    />
                    <div className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                              {r.quiz.course.code}
                            </span>
                            <span className="text-xs text-[var(--text-muted)]">
                              {r.quiz.course.title}
                            </span>
                          </div>
                          <h2 className="mt-1.5 text-base font-semibold text-[var(--text-primary)]">
                            {r.quiz.title}
                          </h2>
                          {r.releasedAt ? (
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              Released{" "}
                              {new Intl.DateTimeFormat("en-ET", {
                                timeZone: COLLEGE_INFO.timezone,
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(r.releasedAt))}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <div className="flex items-center gap-2.5">
                            <span className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                              {r.totalScore.toString()} / {r.maxScore.toString()}
                            </span>
                            <Badge
                              tone={r.passed ? "success" : "danger"}
                              icon={
                                r.passed ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                )
                              }
                            >
                              {r.passed ? "Passed" : "Did not pass"}
                            </Badge>
                          </div>
                          <span className="text-xs font-medium tabular-nums text-[var(--text-muted)]">
                            {r.percentage.toString()}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            r.passed ? "bg-[var(--status-success)]" : "bg-[var(--status-danger)]",
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {canViewAnswers ? (
                        <div className="mt-4 flex items-center justify-end border-t border-[var(--border-subtle)] pt-3">
                          <Link
                            href={`/student/results/${r.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[var(--brand-primary)]/35 bg-[var(--brand-primary-soft)]/50 px-3 text-xs font-medium text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary-soft)]"
                          >
                            <span>View exam &amp; answers</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
