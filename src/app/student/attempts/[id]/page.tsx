import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ExamRunner } from "@/components/student/exam-runner";
import { requirePageRole } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { type RawQuestionSnapshot, sanitizeSnapshotForStudent } from "@/lib/exam-engine";
import {
  acquireOrVerifyExamSessionLock,
  CONCURRENT_EXAM_MESSAGE,
  CONCURRENT_EXAM_TITLE,
} from "@/lib/exam-session-lock";
import { resolveCompanionName } from "@/lib/i18n/exam-messages";
import {
  getAttemptQuestionsPerPage,
  getQuizLockSingleSession,
  getQuizSuspiciousMonitoring,
} from "@/lib/quiz-review";
import { getUserPreferences } from "@/lib/user-preferences";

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
          id: true,
          title: true,
          instructions: true,
          course: { select: { code: true, title: true } },
          creator: { select: { gender: true } },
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

  // Enforce atomic lease-based session lock before exposing any exam questions.
  // Allows same session, unlocked attempts, and expired leases (after power outage / crash).
  let recoveredAfterOutage = false;
  if (attempt.status === "IN_PROGRESS") {
    const enforceLock = await getQuizLockSingleSession(db, attempt.quiz.id);
    const lockResult = await acquireOrVerifyExamSessionLock(db, {
      attemptId: attempt.id,
      studentId: session.user.id,
      authSessionId: session.sessionId,
      enforceLock,
    });

    if (!lockResult.allowed && lockResult.reason === "CONCURRENT_ACTIVE_SESSION") {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-6">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {CONCURRENT_EXAM_TITLE}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {CONCURRENT_EXAM_MESSAGE}
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <Link
                href={`/student/attempts/${attempt.id}`}
                className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:opacity-95"
              >
                Retry Connection
              </Link>
              <Link
                href="/student/quizzes"
                className="inline-flex h-10 items-center justify-center rounded-[8px] border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                Back to My Quizzes
              </Link>
            </div>
          </div>
        </div>
      );
    }

    if (lockResult.allowed) {
      recoveredAfterOutage = lockResult.recovered;
    }
  }

  // Strictly strip correct answers and explanations before rendering exam screen!
  const sanitizedQuestions = attempt.questions.map((aq) =>
    sanitizeSnapshotForStudent(
      aq.snapshotJson as unknown as RawQuestionSnapshot,
      aq.displayOrder,
      (aq.optionOrderJson as string[] | null) ?? null,
    ),
  );

  const [tabSwitchCount, questionsPerPage, userPrefs, suspiciousMonitoringEnabled] =
    await Promise.all([
      db.attemptEvent.count({
        where: {
          attemptId: attempt.id,
          eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] },
        },
      }),
      getAttemptQuestionsPerPage(db, attempt.id, attempt.quiz.id),
      getUserPreferences(db, session.user.id),
      getQuizSuspiciousMonitoring(db, attempt.quiz.id),
    ]);

  const initialLocale = session.user.preferredLocale === "am" ? "am" : "en";
  const assistantName = resolveCompanionName(attempt.quiz.creator.gender);

  return (
    <ExamRunner
      attemptId={attempt.id}
      courseLabel={`${attempt.quiz.course.code} — ${attempt.quiz.course.title}`}
      quizTitle={attempt.quiz.title}
      quizInstructions={attempt.quiz.instructions}
      studentName={session.user.fullName}
      studentIdLabel={session.user.studentId ?? session.user.email ?? ""}
      serverNowIso={new Date().toISOString()}
      deadlineAtIso={attempt.deadlineAt.toISOString()}
      initialStatus={attempt.status}
      questions={sanitizedQuestions}
      initialAnswers={attempt.answers}
      recoveredAfterOutage={recoveredAfterOutage}
      initialTabSwitchCount={tabSwitchCount}
      initialLocale={initialLocale}
      questionsPerPage={questionsPerPage}
      assistantName={assistantName}
      initialWptcAiEnabled={userPrefs.wptcAiEnabled}
      suspiciousMonitoringEnabled={suspiciousMonitoringEnabled}
    />
  );
}
