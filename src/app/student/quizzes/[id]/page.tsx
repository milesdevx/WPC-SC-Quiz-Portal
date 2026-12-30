import {
  AlertCircle,
  ArrowLeft,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Lock,
  Repeat,
  User,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppShell } from "@/components/layout/app-shell";
import { MathText } from "@/components/math/math-text";
import { StartQuizPanel } from "@/components/student/start-quiz-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";
import { redirectIfActiveExam } from "@/lib/exam-active-guard";

const uuidSchema = z.string().uuid();

export const dynamic = "force-dynamic";

function formatEthiopiaDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: COLLEGE_INFO.timezone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function formatDurationDelta(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export default async function StudentQuizStartPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageRole(["STUDENT"]);
  await redirectIfActiveExam(session.user.id);
  const { id } = await params;

  const userProp = {
    id: session.user.id,
    fullName: session.user.fullName,
    role: session.user.role,
    roleLabel: roleLabel(session.user.role),
    email: session.user.email,
    studentId: session.user.studentId,
  };

  if (!uuidSchema.safeParse(id).success) {
    return (
      <AppShell
        user={userProp}
        breadcrumbs={[
          { label: "Student", href: "/student" },
          { label: "Quizzes", href: "/student/quizzes" },
          { label: "Not found" },
        ]}
      >
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">
            Invalid quiz link
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            This quiz link is malformed or no longer valid.
          </p>
          <Link
            href="/student/quizzes"
            className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to my quizzes</span>
          </Link>
        </div>
      </AppShell>
    );
  }

  const quiz = await db.quiz.findUnique({
    where: { id, archivedAt: null },
    include: {
      course: { select: { code: true, title: true } },
      creator: { select: { fullName: true } },
      assignments: { select: { sectionId: true } },
      accommodations: { where: { studentId: session.user.id }, take: 1 },
      questions: {
        select: {
          marksOverride: true,
          questionVersion: { select: { marks: true } },
        },
      },
      attempts: {
        where: { studentId: session.user.id },
        orderBy: { attemptNumber: "desc" },
        select: { id: true, status: true },
      },
    },
  });

  if (quiz?.status !== "PUBLISHED") {
    const isClosed = quiz?.status === "CLOSED";
    const heading = isClosed
      ? "This quiz is closed"
      : quiz
        ? "Quiz not available yet"
        : "Quiz not found";
    const description = isClosed
      ? "This examination has been closed by your instructor and is no longer accepting attempts."
      : quiz
        ? "This quiz has not been published yet. Please check back later or contact your instructor."
        : "This quiz could not be found. It may have been removed or the link may be outdated.";

    return (
      <AppShell
        user={userProp}
        breadcrumbs={[
          { label: "Student", href: "/student" },
          { label: "Quizzes", href: "/student/quizzes" },
          { label: heading },
        ]}
      >
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">{heading}</h1>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">
            {description}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/student/quizzes"
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to my quizzes</span>
            </Link>
            <Link
              href="/student/results"
              className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              View my results
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const enrolled = await db.enrollment.findFirst({
    where: {
      studentId: session.user.id,
      sectionId: { in: quiz.assignments.map((a) => a.sectionId) },
    },
    select: { id: true },
  });
  if (!enrolled) redirect("/forbidden");

  const now = new Date();
  const accomm = quiz.accommodations[0];
  const activeAttempt = quiz.attempts.find((a) => a.status === "IN_PROGRESS");
  const maxAllowed = quiz.maxAttempts + (accomm?.extraTries ?? 0);
  const hasReachedMaxAttempts = !activeAttempt && quiz.attempts.length >= maxAllowed;

  const isUpcoming = now.getTime() < quiz.openAt.getTime();
  const isClosedByTime = now.getTime() > quiz.closeAt.getTime();
  const availability: "UPCOMING" | "AVAILABLE" | "CLOSED" = isUpcoming
    ? "UPCOMING"
    : isClosedByTime
      ? "CLOSED"
      : "AVAILABLE";

  const remainingText = isUpcoming
    ? `Opens in ${formatDurationDelta(quiz.openAt.getTime() - now.getTime())}`
    : isClosedByTime
      ? "Ended"
      : `Closes in ${formatDurationDelta(quiz.closeAt.getTime() - now.getTime())}`;

  const randomRules = (quiz.randomRuleJson as Array<{ count?: number }> | null) ?? [];
  const totalQuestions =
    quiz.selectionMode === "RANDOM"
      ? randomRules.reduce((sum, r) => sum + (r.count ?? 0), 0) || quiz.questions.length
      : quiz.questions.length;

  const totalMarks =
    quiz.selectionMode === "RANDOM"
      ? null
      : quiz.questions.reduce(
          (sum, q) => sum + Number(q.marksOverride ?? q.questionVersion.marks),
          0,
        );

  const attemptStatusLabel = hasReachedMaxAttempts
    ? "Submitted"
    : activeAttempt
      ? "In progress"
      : availability === "UPCOMING"
        ? "Upcoming"
        : availability === "CLOSED"
          ? "Closed"
          : "Available";

  const attemptStatusTone = hasReachedMaxAttempts
    ? "success"
    : activeAttempt
      ? "warning"
      : availability === "UPCOMING"
        ? "info"
        : availability === "CLOSED"
          ? "danger"
          : "info";

  return (
    <AppShell
      user={userProp}
      breadcrumbs={[
        { label: "Student", href: "/student" },
        { label: "Quizzes", href: "/student/quizzes" },
        { label: quiz.title },
      ]}
    >
      <div className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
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
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                {quiz.title}
              </h1>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <User className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                <span>Instructor: {quiz.creator.fullName}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {quiz.accessCodeHash ? (
                <Badge tone="neutral" icon={<KeyRound className="h-3 w-3" aria-hidden="true" />}>
                  Password required
                </Badge>
              ) : null}
              <Badge tone={attemptStatusTone}>{attemptStatusLabel}</Badge>
            </div>
          </div>
        </div>

        {/* Summary Metadata */}
        <dl className="grid gap-4 border-b border-[var(--border-subtle)] px-6 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Questions
              </dt>
              <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                {totalQuestions}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Total marks
              </dt>
              <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                {totalMarks !== null ? totalMarks : "Varies"}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Duration
              </dt>
              <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                {quiz.durationMinutes + (accomm?.extraMinutes ?? 0)} minutes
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
              <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                {quiz.attempts.length} / {maxAllowed}
              </dd>
            </div>
          </div>
        </dl>

        {/* Schedule Row (Africa/Nairobi) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
              <CalendarClock className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <span>
                <strong className="text-[var(--text-primary)]">Opens:</strong>{" "}
                <span className="tabular-nums">{formatEthiopiaDateTime(quiz.openAt)}</span>
              </span>
            </span>
            <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
              <CalendarClock className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <span>
                <strong className="text-[var(--text-primary)]">Closes:</strong>{" "}
                <span className="tabular-nums">{formatEthiopiaDateTime(quiz.closeAt)}</span>
              </span>
            </span>
          </div>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {remainingText} &middot; EAT (UTC+3)
          </span>
        </div>

        {/* Instructions */}
        {quiz.instructions ? (
          <div className="px-6 py-5">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-4 py-3.5 text-sm text-[var(--text-secondary)]">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Instructions
              </p>
              <MathText text={quiz.instructions} />
            </div>
          </div>
        ) : null}

        {/* Action Footer */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-6 py-4">
          {hasReachedMaxAttempts ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-[var(--status-success)]"
                  aria-hidden="true"
                />
                <span>
                  <strong>Submitted</strong> — You have completed all <strong>{maxAllowed}</strong>{" "}
                  allowed attempt{maxAllowed === 1 ? "" : "s"}.
                </span>
              </div>
              <Link
                href="/student/results"
                className="inline-flex h-9 items-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-medium text-white hover:opacity-95"
              >
                View my results
              </Link>
            </div>
          ) : activeAttempt || availability === "AVAILABLE" ? (
            <StartQuizPanel
              quizId={quiz.id}
              requiresAccessCode={Boolean(quiz.accessCodeHash)}
              hasActiveAttempt={Boolean(activeAttempt)}
            />
          ) : availability === "UPCOMING" ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                This quiz will open on <strong>{formatEthiopiaDateTime(quiz.openAt)}</strong> (EAT).
              </p>
              <Button disabled variant="secondary">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>Not Yet Available</span>
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                This quiz closed on <strong>{formatEthiopiaDateTime(quiz.closeAt)}</strong> (EAT).
              </p>
              <Button disabled variant="secondary">
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Closed</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
