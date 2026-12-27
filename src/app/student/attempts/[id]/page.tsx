import { notFound, redirect } from "next/navigation";
import { ExamRunner } from "@/components/student/exam-runner";
import { requirePageRole } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { type RawQuestionSnapshot, sanitizeSnapshotForStudent } from "@/lib/exam-engine";

export const dynamic = "force-dynamic";

export default async function StudentAttemptExamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageRole(["STUDENT"]);
  const { id } = await params;

  const attempt = await db.attempt.findUnique({
    where: { id },
    include: {
      quiz: {
        select: {
          title: true,
          course: { select: { code: true, title: true } },
        },
      },
      questions: {
        orderBy: { displayOrder: "asc" },
        select: {
          questionId: true,
          displayOrder: true,
          snapshotJson: true,
          optionOrderJson: true,
        },
      },
      answers: {
        select: {
          questionId: true,
          answerJson: true,
          isFlagged: true,
          revision: true,
        },
      },
    },
  });

  if (!attempt) notFound();
  if (attempt.studentId !== session.user.id) {
    redirect("/forbidden");
  }

  // Strictly strip correct answers and explanations before rendering exam screen!
  const sanitizedQuestions = attempt.questions.map((aq) =>
    sanitizeSnapshotForStudent(
      aq.snapshotJson as unknown as RawQuestionSnapshot,
      aq.displayOrder,
      (aq.optionOrderJson as string[] | null) ?? null,
    ),
  );

  return (
    <ExamRunner
      attemptId={attempt.id}
      courseLabel={`${attempt.quiz.course.code} — ${attempt.quiz.course.title}`}
      quizTitle={attempt.quiz.title}
      studentName={session.user.fullName}
      studentIdLabel={session.user.studentId ?? session.user.email ?? ""}
      serverNowIso={new Date().toISOString()}
      deadlineAtIso={attempt.deadlineAt.toISOString()}
      initialStatus={attempt.status}
      questions={sanitizedQuestions}
      initialAnswers={attempt.answers}
    />
  );
}
