import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import type { RawQuestionSnapshot } from "@/lib/exam-engine";
import { getQuizShowAnswers } from "@/lib/quiz-review";

export const dynamic = "force-dynamic";

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatStudentAnswer(snapshot: RawQuestionSnapshot, answerJson: unknown): string {
  if (answerJson === null || answerJson === undefined || answerJson === "") {
    return "No answer submitted";
  }

  const optMap = new Map(snapshot.options.map((o) => [o.optionKey, o.text]));

  if (snapshot.type === "SINGLE_CHOICE" || snapshot.type === "TRUE_FALSE") {
    const key = String(answerJson);
    return optMap.get(key) ?? key;
  }

  if (snapshot.type === "MULTIPLE_CHOICE" && Array.isArray(answerJson)) {
    const labels = answerJson.map((k) => optMap.get(String(k)) ?? String(k));
    return labels.length > 0 ? labels.join(", ") : "No answer submitted";
  }

  if (
    snapshot.type === "MATCHING" &&
    typeof answerJson === "object" &&
    !Array.isArray(answerJson)
  ) {
    const pairs = answerJson as Record<string, string>;
    const entries = snapshot.options.map(
      (o) => `${o.text} → ${pairs[o.optionKey]?.trim() || "(unmatched)"}`,
    );
    return entries.length > 0 ? entries.join(" | ") : "No answer submitted";
  }

  if (snapshot.type === "ORDERING" && Array.isArray(answerJson)) {
    const labels = answerJson.map((k) => optMap.get(String(k)) ?? String(k));
    return labels.length > 0 ? labels.join(" → ") : "No answer submitted";
  }

  return String(answerJson);
}

function formatCorrectAnswer(snapshot: RawQuestionSnapshot): string | null {
  if (snapshot.type === "SINGLE_CHOICE" || snapshot.type === "TRUE_FALSE") {
    const correct = snapshot.options.find((o) => o.isCorrect);
    return correct ? correct.text : null;
  }

  if (snapshot.type === "MULTIPLE_CHOICE") {
    const correct = snapshot.options.filter((o) => o.isCorrect).map((o) => o.text);
    return correct.length > 0 ? correct.join(", ") : null;
  }

  if (snapshot.type === "MATCHING") {
    const pairs = snapshot.options
      .filter((o) => Boolean(o.matchTarget))
      .map((o) => `${o.text} → ${o.matchTarget}`);
    return pairs.length > 0 ? pairs.join(" | ") : null;
  }

  if (snapshot.type === "ORDERING") {
    const labels = snapshot.options.map((o) => o.text);
    return labels.length > 0 ? labels.join(" → ") : null;
  }

  if (snapshot.type === "NUMERIC") {
    const keyObj = (snapshot.answerKeyJson ?? {}) as { value?: number; tolerance?: number };
    if (typeof keyObj.value === "number") {
      const tol =
        typeof keyObj.tolerance === "number" && keyObj.tolerance > 0 ? keyObj.tolerance : 0;
      return tol > 0 ? `${keyObj.value} (±${tol})` : String(keyObj.value);
    }
    return null;
  }

  if (snapshot.type === "FILL_IN_BLANK") {
    const keyObj = (snapshot.answerKeyJson ?? {}) as { accepted?: string[]; value?: string };
    const accepted = keyObj.accepted ?? (keyObj.value ? [keyObj.value] : []);
    return accepted.length > 0 ? accepted.join(" / ") : null;
  }

  return null;
}

export default async function StudentResultReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageRole(["STUDENT"]);
  const { id } = await params;

  const result = await db.result.findUnique({
    where: { id },
    include: {
      quiz: {
        select: {
          id: true,
          title: true,
          course: { select: { code: true, title: true } },
        },
      },
      attempt: {
        include: {
          questions: { orderBy: { displayOrder: "asc" } },
          answers: { include: { grade: true } },
        },
      },
    },
  });

  if (!result || result.studentId !== session.user.id || !result.releasedAt) {
    notFound();
  }

  const canViewAnswers = await getQuizShowAnswers(db, result.quizId);
  if (!canViewAnswers) {
    redirect("/student/results");
  }

  const answerMap = new Map(result.attempt.answers.map((a) => [a.questionId, a]));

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
        { label: "Results", href: "/student/results" },
        { label: result.quiz.title },
      ]}
    >
      <div className="space-y-6">
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <Link
                href="/student/results"
                className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--brand-primary)] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to results</span>
              </Link>
              <p className="text-xs text-[var(--text-muted)]">
                {result.quiz.course.code} — {result.quiz.course.title}
              </p>
              <h1 className="mt-0.5 text-xl font-semibold">{result.quiz.title}</h1>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-lg font-semibold tabular-nums">
                {result.totalScore.toString()} / {result.maxScore.toString()} (
                {result.percentage.toString()}%)
              </span>
              <Badge tone={result.passed ? "success" : "danger"}>
                {result.passed ? "Passed" : "Did not pass"}
              </Badge>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {result.attempt.questions.map((aq, index) => {
            const snap = aq.snapshotJson as unknown as RawQuestionSnapshot;
            const ans = answerMap.get(aq.questionId);
            const awarded = ans?.grade ? Number(ans.grade.awardedMarks) : 0;
            const maxMarks = Number(aq.marks);
            const isFullMarks = awarded >= maxMarks && maxMarks > 0;
            const studentAnswer = formatStudentAnswer(snap, ans?.answerJson);
            const correctAnswer = formatCorrectAnswer(snap);

            return (
              <section
                key={aq.id}
                className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {isFullMarks ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Question {index + 1}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
                        {stripHtml(snap.stem)}
                      </p>
                    </div>
                  </div>
                  <Badge tone={isFullMarks ? "success" : awarded > 0 ? "warning" : "danger"}>
                    {awarded} / {maxMarks} marks
                  </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3 text-sm">
                    <p className="text-xs font-medium text-[var(--text-muted)]">Your answer</p>
                    <p className="mt-1 whitespace-pre-wrap text-[var(--text-primary)]">
                      {studentAnswer}
                    </p>
                  </div>
                  {correctAnswer ? (
                    <div className="rounded-[6px] border border-emerald-200 bg-emerald-50/70 p-3 text-sm dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        Correct answer
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-emerald-950 dark:text-emerald-100">
                        {correctAnswer}
                      </p>
                    </div>
                  ) : null}
                </div>

                {snap.explanation ? (
                  <p className="rounded-[6px] bg-[var(--bg-muted)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold">Explanation:</span>{" "}
                    {stripHtml(snap.explanation)}
                  </p>
                ) : null}

                {ans?.grade?.comment ? (
                  <p className="rounded-[6px] border border-[var(--brand-primary)]/30 bg-[var(--brand-primary-soft)] px-3 py-2 text-xs text-[var(--text-primary)]">
                    <span className="font-semibold">Instructor feedback:</span> {ans.grade.comment}
                  </p>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
