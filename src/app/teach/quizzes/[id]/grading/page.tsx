import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { GradingPanel, type ManualQueueItem } from "@/components/teach/grading-panel";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import type { RawQuestionSnapshot } from "@/lib/exam-engine";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { getQuizShowAnswers } from "@/lib/quiz-review";

export const dynamic = "force-dynamic";

export default async function QuizGradingPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { code: true } },
      attempts: {
        where: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "FORCE_SUBMITTED"] } },
        include: {
          student: { select: { fullName: true } },
          questions: true,
          answers: { include: { grade: true } },
        },
      },
    },
  });
  if (!quiz) notFound();
  if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) redirect("/forbidden");

  const manualItems: ManualQueueItem[] = [];
  for (const att of quiz.attempts) {
    const qMap = new Map(att.questions.map((q) => [q.questionId, q]));
    for (const ans of att.answers) {
      const aq = qMap.get(ans.questionId);
      if (!aq) continue;
      const snap = aq.snapshotJson as unknown as RawQuestionSnapshot;
      if (snap.type === "SHORT_ANSWER" || snap.type === "ESSAY") {
        manualItems.push({
          attemptAnswerId: ans.id,
          attemptId: att.id,
          studentName: att.student.fullName,
          questionStem: snap.stem,
          answerText: typeof ans.answerJson === "string" ? ans.answerJson : "",
          maxMarks: Number(aq.marks),
          currentMarks: ans.grade ? Number(ans.grade.awardedMarks) : null,
          currentComment: ans.grade?.comment ?? null,
        });
      }
    }
  }

  const showAnswers = await getQuizShowAnswers(db, quiz.id);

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
        { label: "Grading" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold">Grading: {quiz.title}</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          {quiz.course.code} &middot; {quiz.attempts.length} submitted attempt(s)
        </p>
        <GradingPanel
          quizId={quiz.id}
          manualItems={manualItems}
          isReleased={quiz.resultsReleasedAt !== null}
          initialShowAnswers={showAnswers}
        />
      </div>
    </AppShell>
  );
}
