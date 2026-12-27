import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { MathText } from "@/components/math/math-text";
import { StartQuizPanel } from "@/components/student/start-quiz-panel";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function StudentQuizStartPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageRole(["STUDENT"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id, archivedAt: null },
    include: {
      course: { select: { code: true, title: true } },
      assignments: { select: { sectionId: true } },
      accommodations: { where: { studentId: session.user.id }, take: 1 },
      attempts: {
        where: { studentId: session.user.id },
        orderBy: { attemptNumber: "desc" },
        select: { id: true, status: true },
      },
    },
  });

  if (quiz?.status !== "PUBLISHED") notFound();

  const enrolled = await db.enrollment.findFirst({
    where: {
      studentId: session.user.id,
      sectionId: { in: quiz.assignments.map((a) => a.sectionId) },
    },
    select: { id: true },
  });
  if (!enrolled) redirect("/forbidden");

  const accomm = quiz.accommodations[0];
  const activeAttempt = quiz.attempts.find((a) => a.status === "IN_PROGRESS");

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
        { label: "Student", href: "/student" },
        { label: "Quizzes", href: "/student/quizzes" },
        { label: quiz.title },
      ]}
    >
      <div className="space-y-6 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="border-b border-[var(--border-subtle)] pb-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {quiz.course.code} — {quiz.course.title}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{quiz.title}</h1>
        </div>

        {quiz.instructions ? (
          <div className="text-sm text-[var(--text-secondary)]">
            <MathText text={quiz.instructions} />
          </div>
        ) : null}

        <dl className="grid gap-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Opens</dt>
            <dd className="mt-1 font-medium">
              {new Intl.DateTimeFormat("en-ET", {
                timeZone: COLLEGE_INFO.timezone,
                dateStyle: "short",
                timeStyle: "short",
              }).format(quiz.openAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Closes</dt>
            <dd className="mt-1 font-medium">
              {new Intl.DateTimeFormat("en-ET", {
                timeZone: COLLEGE_INFO.timezone,
                dateStyle: "short",
                timeStyle: "short",
              }).format(quiz.closeAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Time limit</dt>
            <dd className="mt-1 font-medium">
              {quiz.durationMinutes + (accomm?.extraMinutes ?? 0)} minutes
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Attempts allowed</dt>
            <dd className="mt-1 font-medium">
              {quiz.attempts.length} / {quiz.maxAttempts + (accomm?.extraTries ?? 0)}
            </dd>
          </div>
        </dl>

        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--text-secondary)]">
          <li>Answers save automatically whenever you select or type an answer.</li>
          <li>The server owns your deadline — expired attempts are auto-submitted.</li>
          <li>Tab switches, copy, and paste events are logged for your instructor.</li>
        </ul>

        <StartQuizPanel
          quizId={quiz.id}
          requiresAccessCode={Boolean(quiz.accessCodeHash)}
          hasActiveAttempt={Boolean(activeAttempt)}
        />
      </div>
    </AppShell>
  );
}
