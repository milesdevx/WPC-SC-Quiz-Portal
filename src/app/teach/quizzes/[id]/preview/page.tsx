import {
  Activity,
  Award,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FileText,
  Lock,
  Pencil,
  Repeat,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { MathText } from "@/components/math/math-text";
import { QuizWorkflowActions } from "@/components/teach/quiz-builder-form";
import { ResetExtraAttemptsButton } from "@/components/teach/reset-extra-attempts-button";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { isQuizQuestionListLocked } from "@/lib/quiz-workflow";

export const dynamic = "force-dynamic";

export default async function QuizPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR", "DEPT_HEAD"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, title: true, departmentId: true } },
      assignments: { include: { section: { select: { code: true, name: true } } } },
      questions: {
        orderBy: { sortOrder: "asc" },
        include: {
          question: { select: { type: true, difficulty: true } },
          questionVersion: {
            include: { options: { orderBy: { sortOrder: "asc" } } },
          },
        },
      },
      approvals: {
        orderBy: { createdAt: "desc" },
        include: { reviewer: { select: { fullName: true } } },
      },
      accommodations: {
        where: { extraTries: { gt: 0 } },
        select: { studentId: true, extraTries: true },
      },
    },
  });

  if (!quiz) notFound();

  if (session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) {
      redirect("/forbidden");
    }
  } else if (!getDeptHeadDepartmentIds(session.user).includes(quiz.course.departmentId)) {
    redirect("/forbidden");
  }

  const locked = isQuizQuestionListLocked(quiz.status);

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
          label: session.user.role === "DEPT_HEAD" ? "Department Head" : "Instructor",
          href: session.user.role === "DEPT_HEAD" ? "/head" : "/teach",
        },
        { label: quiz.title },
      ]}
    >
      <div className="space-y-6">
        <section className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          {/* Header Banner */}
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-mono font-semibold text-[var(--brand-primary)] ring-1 ring-[var(--border-subtle)]">
                    {quiz.course.code}
                  </span>
                  <span className="truncate">{quiz.course.title}</span>
                </div>
                <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {quiz.title}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    quiz.status === "PUBLISHED"
                      ? "success"
                      : quiz.status === "REJECTED"
                        ? "danger"
                        : "info"
                  }
                >
                  {quiz.status}
                </Badge>
                {locked ? (
                  <Badge tone="neutral" icon={<Lock className="h-3 w-3" aria-hidden="true" />}>
                    Versions locked
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>

          {/* Metadata Strip */}
          <dl className="grid gap-4 border-b border-[var(--border-subtle)] px-6 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Duration
                </dt>
                <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {quiz.durationMinutes} min
                </dd>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                <Repeat className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Attempts
                </dt>
                <dd className="flex flex-wrap items-center gap-x-1.5 font-semibold tabular-nums text-[var(--text-primary)]">
                  <span>{quiz.maxAttempts} allowed</span>
                  {quiz.accommodations.length > 0 ? (
                    <>
                      <span className="text-xs font-medium text-[var(--brand-primary)]">
                        (+extra for {quiz.accommodations.length})
                      </span>
                      {session.user.role === "INSTRUCTOR" ? (
                        <ResetExtraAttemptsButton
                          quizId={quiz.id}
                          baseAttempts={quiz.maxAttempts}
                        />
                      ) : null}
                    </>
                  ) : null}
                </dd>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                <Award className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Pass mark
                </dt>
                <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {quiz.passMarkPercent.toString()}%
                </dd>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Questions
                </dt>
                <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {quiz.questions.length}
                </dd>
              </div>
            </div>
          </dl>

          {/* Schedule & Instructions */}
          <div className="space-y-3 px-6 py-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock
                  className="h-3.5 w-3.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-[var(--text-primary)]">Opens:</strong>{" "}
                  {quiz.openAt.toLocaleString("en-ET", { timeZone: "Africa/Nairobi" })}
                </span>
              </span>
              <span>
                <strong className="text-[var(--text-primary)]">Closes:</strong>{" "}
                {quiz.closeAt.toLocaleString("en-ET", { timeZone: "Africa/Nairobi" })}
              </span>
            </div>

            {quiz.instructions ? (
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-4 py-3 text-sm text-[var(--text-secondary)]">
                <MathText text={quiz.instructions} />
              </div>
            ) : null}
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-6 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {session.user.role === "INSTRUCTOR" ? (
                <Link
                  href={`/teach/quizzes/${quiz.id}/edit`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Edit quiz</span>
                </Link>
              ) : null}
              <Link
                href={`/teach/quizzes/${quiz.id}/monitor`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <Activity className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Live monitor</span>
              </Link>
              {session.user.role === "INSTRUCTOR" ? (
                <Link
                  href={`/teach/quizzes/${quiz.id}/grading`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                >
                  <ClipboardCheck
                    className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <span>Grading</span>
                </Link>
              ) : null}
              <Link
                href={`/teach/quizzes/${quiz.id}/results`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <BarChart3
                  className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>Results</span>
              </Link>
            </div>

            <QuizWorkflowActions
              quizId={quiz.id}
              status={quiz.status}
              canSubmit={session.user.role === "INSTRUCTOR"}
              canPublish={session.user.role === "INSTRUCTOR" || session.user.role === "DEPT_HEAD"}
              canClose={session.user.role === "INSTRUCTOR" || session.user.role === "DEPT_HEAD"}
            />
          </div>
        </section>

        <section className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="text-base font-semibold">
            Instructor preview (
            {quiz.selectionMode === "RANDOM"
              ? "Random draw"
              : `${quiz.questions.length} pinned questions`}
            )
          </h2>

          {quiz.questions.map((qq, index) => (
            <article
              key={qq.id}
              className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
            >
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>
                  Question {index + 1} &middot; {qq.question.type} &middot; v
                  {qq.questionVersion.versionNo}
                </span>
                <span>{qq.questionVersion.marks.toString()} marks</span>
              </div>
              <div className="mt-2 text-base text-[var(--text-primary)]">
                <MathText text={qq.questionVersion.stem} />
              </div>
              {qq.questionVersion.options.length > 0 ? (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {qq.questionVersion.options.map((opt) => (
                    <li
                      key={opt.id}
                      className="flex items-center gap-2 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                    >
                      <span className="font-mono text-xs font-semibold">{opt.optionKey}.</span>
                      <MathText text={opt.text} />
                      {opt.isCorrect ? (
                        <Badge tone="success" className="ml-auto">
                          Correct
                        </Badge>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </section>

        {quiz.approvals.length > 0 ? (
          <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-base font-semibold">Approval history</h2>
            <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-sm">
              {quiz.approvals.map((a) => (
                <li key={a.id} className="py-2">
                  <span className="font-medium">{a.decision}</span> by {a.reviewer.fullName}
                  {a.comment ? (
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{a.comment}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
