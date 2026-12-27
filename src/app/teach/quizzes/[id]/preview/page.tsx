import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { MathText } from "@/components/math/math-text";
import { QuizWorkflowActions } from "@/components/teach/quiz-builder-form";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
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
    },
  });

  if (!quiz) notFound();

  if (session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) {
      redirect("/forbidden");
    }
  } else if (quiz.course.departmentId !== session.user.departmentId) {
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
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">{quiz.title}</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {quiz.course.code} — {quiz.course.title} &middot; {quiz.durationMinutes} min
                &middot; {quiz.maxAttempts} attempt(s) &middot; Pass:{" "}
                {quiz.passMarkPercent.toString()}%
              </p>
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

          {quiz.instructions ? (
            <div className="mt-4 text-sm text-[var(--text-secondary)]">
              <MathText text={quiz.instructions} />
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {session.user.role === "INSTRUCTOR" ? (
              <Link
                href={`/teach/quizzes/${quiz.id}/edit`}
                className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                Edit quiz
              </Link>
            ) : null}
            <Link
              href={`/teach/quizzes/${quiz.id}/monitor`}
              className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              Live monitor
            </Link>
            {session.user.role === "INSTRUCTOR" ? (
              <Link
                href={`/teach/quizzes/${quiz.id}/grading`}
                className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                Grading
              </Link>
            ) : null}
            <Link
              href={`/teach/quizzes/${quiz.id}/results`}
              className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              Results
            </Link>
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
