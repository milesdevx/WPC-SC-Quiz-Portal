import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { QuizEditForm } from "@/components/teach/quiz-edit-form";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { getQuizLockSingleSession, getQuizQuestionsPerPage } from "@/lib/quiz-review";
import { isQuizQuestionListLocked } from "@/lib/quiz-workflow";

export const dynamic = "force-dynamic";

export default async function EditQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, title: true } },
      questions: { select: { questionId: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!quiz) notFound();

  if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) {
    redirect("/forbidden");
  }

  const availableQuestions = await db.question.findMany({
    where: { courseId: quiz.courseId, archivedAt: null },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      difficulty: true,
      versions: { orderBy: { versionNo: "desc" }, take: 1, select: { stem: true } },
    },
  });

  const [locked, lockSingleSession, questionsPerPage] = await Promise.all([
    Promise.resolve(isQuizQuestionListLocked(quiz.status)),
    getQuizLockSingleSession(db, quiz.id),
    getQuizQuestionsPerPage(db, quiz.id),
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
        { label: "Instructor", href: "/teach" },
        { label: quiz.title, href: `/teach/quizzes/${quiz.id}/preview` },
        { label: "Edit" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Edit quiz</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          {quiz.course.code} — {quiz.course.title}
        </p>
        <QuizEditForm
          quizId={quiz.id}
          initialTitle={quiz.title}
          initialInstructions={quiz.instructions ?? ""}
          initialDurationMinutes={quiz.durationMinutes}
          initialMaxAttempts={quiz.maxAttempts}
          initialQuestionsPerPage={questionsPerPage}
          initialHasAccessCode={Boolean(quiz.accessCodeHash)}
          initialLockSingleSession={lockSingleSession}
          initialOpenAt={quiz.openAt.toISOString()}
          initialCloseAt={quiz.closeAt.toISOString()}
          initialShuffleQuestions={quiz.shuffleQuestions}
          initialShuffleOptions={quiz.shuffleOptions}
          initialSelectedQuestionIds={quiz.questions.map((q) => q.questionId)}
          availableQuestions={availableQuestions.map((q) => ({
            id: q.id,
            type: q.type,
            difficulty: q.difficulty,
            stem: q.versions[0]?.stem ?? "",
          }))}
          locked={locked}
          status={quiz.status}
        />
      </div>
    </AppShell>
  );
}
