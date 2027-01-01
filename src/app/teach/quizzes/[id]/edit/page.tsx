import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { QuizEditForm } from "@/components/teach/quiz-edit-form";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getInstructorCourseIds } from "@/lib/question-validation";
import { buildQuizQuestionGroups } from "@/lib/quiz-question-groups";
import {
  getQuizLockSingleSession,
  getQuizQuestionsPerPage,
  getQuizSuspiciousMonitoring,
} from "@/lib/quiz-review";
import { isQuizQuestionListLocked } from "@/lib/quiz-workflow";

export const dynamic = "force-dynamic";

export default async function EditQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR", "SUPERADMIN"]);
  const { id } = await params;
  const isSuperadmin = session.user.role === "SUPERADMIN";

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, title: true } },
      questions: { select: { questionId: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!quiz) notFound();

  const allowedCourseIds = isSuperadmin ? null : await getInstructorCourseIds(session.user.id);
  if (allowedCourseIds && !allowedCourseIds.includes(quiz.courseId)) {
    redirect("/forbidden");
  }

  const courseScopeWhere = allowedCourseIds ? { courseId: { in: allowedCourseIds } } : {};

  const [
    quizzesForSelection,
    unassignedQuestions,
    lockSingleSession,
    questionsPerPage,
    suspiciousMonitoringEnabled,
  ] = await Promise.all([
    db.quiz.findMany({
      where: { archivedAt: null, ...courseScopeWhere },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        title: true,
        status: true,
        courseId: true,
        course: { select: { id: true, code: true, title: true } },
        questions: {
          where: { question: { archivedAt: null } },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            questionId: true,
            sortOrder: true,
            marksOverride: true,
            question: { select: { id: true, type: true, courseId: true } },
            questionVersion: {
              select: {
                id: true,
                stem: true,
                marks: true,
                options: {
                  orderBy: { sortOrder: "asc" },
                  select: { id: true, optionKey: true, text: true, isCorrect: true },
                },
              },
            },
          },
        },
      },
    }),
    db.question.findMany({
      where: {
        archivedAt: null,
        ...courseScopeWhere,
        quizQuestions: { none: { quiz: { archivedAt: null } } },
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: {
        id: true,
        type: true,
        courseId: true,
        course: { select: { id: true, code: true, title: true } },
        versions: {
          orderBy: { versionNo: "desc" },
          take: 1,
          select: {
            id: true,
            stem: true,
            marks: true,
            options: {
              orderBy: { sortOrder: "asc" },
              select: { id: true, optionKey: true, text: true, isCorrect: true },
            },
          },
        },
      },
    }),
    getQuizLockSingleSession(db, quiz.id),
    getQuizQuestionsPerPage(db, quiz.id),
    getQuizSuspiciousMonitoring(db, quiz.id),
  ]);

  const initialSelectedQuestionIds = quiz.questions.map((q) => q.questionId);
  const quizQuestionGroups = buildQuizQuestionGroups({
    currentQuizId: quiz.id,
    initialQuestionIds: initialSelectedQuestionIds,
    quizzes: quizzesForSelection,
    unassignedQuestions,
  });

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
          label: isSuperadmin ? "Superadmin" : "Instructor",
          href: isSuperadmin ? "/super/settings" : "/teach",
        },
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
          initialSuspiciousMonitoringEnabled={suspiciousMonitoringEnabled}
          initialOpenAt={quiz.openAt.toISOString()}
          initialCloseAt={quiz.closeAt.toISOString()}
          initialShuffleQuestions={quiz.shuffleQuestions}
          initialShuffleOptions={quiz.shuffleOptions}
          initialSelectedQuestionIds={initialSelectedQuestionIds}
          quizQuestionGroups={quizQuestionGroups}
          locked={locked}
          status={quiz.status}
        />
      </div>
    </AppShell>
  );
}
