import { ArrowLeft, Clock, Play } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";
import { isLeaseExpired } from "@/lib/exam-session-lock";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatRemaining(deadlineAt: Date, now: Date): string {
  const remainingSec = Math.max(0, Math.floor((deadlineAt.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-ET", {
    timeZone: COLLEGE_INFO.timezone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function StudentQuizzesPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string }>;
}) {
  const session = await requirePageRole(["STUDENT"]);
  const sp = await searchParams;
  const rawCourseId = sp.courseId?.trim() || "";
  const filterCourseId = uuidSchema.safeParse(rawCourseId).success ? rawCourseId : null;
  const now = new Date();

  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id },
    select: {
      sectionId: true,
      section: {
        select: {
          course: { select: { id: true, code: true, title: true } },
        },
      },
    },
  });
  const sectionIds = enrollments.map((e) => e.sectionId);
  const selectedCourse = filterCourseId
    ? (enrollments.find((e) => e.section.course.id === filterCourseId)?.section.course ?? null)
    : null;

  const quizzes =
    sectionIds.length > 0
      ? await db.quiz.findMany({
          where: {
            status: "PUBLISHED",
            archivedAt: null,
            ...(filterCourseId ? { courseId: filterCourseId } : {}),
            assignments: { some: { sectionId: { in: sectionIds } } },
          },
          orderBy: { openAt: "asc" },
          select: {
            id: true,
            title: true,
            openAt: true,
            closeAt: true,
            durationMinutes: true,
            maxAttempts: true,
            course: { select: { id: true, code: true, title: true } },
            attempts: {
              where: { studentId: session.user.id },
              select: {
                id: true,
                attemptNumber: true,
                status: true,
                deadlineAt: true,
                lastActivityAt: true,
                activeSessionToken: true,
                _count: { select: { answers: true } },
                answers: {
                  orderBy: { savedAt: "desc" },
                  take: 1,
                  select: { savedAt: true },
                },
              },
              orderBy: { attemptNumber: "desc" },
            },
          },
        })
      : [];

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
        ...(selectedCourse
          ? [{ label: "Quizzes", href: "/student/quizzes" }, { label: selectedCourse.code }]
          : [{ label: "Quizzes" }]),
      ]}
    >
      <div className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {selectedCourse ? `${selectedCourse.code} — ${selectedCourse.title}` : "My quizzes"}
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {selectedCourse
                ? "Select an available quiz to start, or click Resume Quiz to continue an unfinished attempt."
                : "All published quizzes assigned to your enrolled courses and sections."}
            </p>
          </div>
          {selectedCourse ? (
            <Link
              href="/student/quizzes"
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All quizzes</span>
            </Link>
          ) : null}
        </div>

        {quizzes.length === 0 ? (
          <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] p-10 text-center text-sm text-[var(--text-muted)]">
            No published quizzes are assigned to {selectedCourse ? "this course" : "your sections"}{" "}
            right now.
          </p>
        ) : (
          <div className="space-y-3">
            {quizzes.map((q) => {
              const active = q.attempts.find((a) => a.status === "IN_PROGRESS") ?? null;
              const isExpired = active ? active.deadlineAt.getTime() <= now.getTime() : false;
              const isInterrupted = active
                ? !isExpired &&
                  (!active.activeSessionToken || isLeaseExpired(active.lastActivityAt, now))
                : false;
              const lastSaved = active
                ? (active.answers[0]?.savedAt ?? active.lastActivityAt)
                : null;

              return (
                <div
                  key={q.id}
                  className={`rounded-[10px] border p-4 transition-colors ${
                    active && !isExpired
                      ? "border-amber-400/60 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/25"
                      : "border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 hover:border-[var(--brand-primary)]/50"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        {q.course.code} — {q.course.title}
                      </p>
                      <Link
                        href={`/student/quizzes/${q.id}`}
                        className="mt-0.5 block text-base font-semibold text-[var(--text-primary)] hover:text-[var(--brand-primary)] hover:underline"
                      >
                        {q.title}
                      </Link>
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {q.durationMinutes} min &middot; Closes {formatDateTime(q.closeAt)}
                        </span>
                      </p>

                      {/* Unfinished Attempt Details */}
                      {active ? (
                        <dl className="mt-3 grid gap-x-5 gap-y-1.5 border-t border-amber-300/50 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-amber-800/60">
                          <div>
                            <dt className="font-medium text-[var(--text-muted)]">Attempt</dt>
                            <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                              Attempt #{active.attemptNumber}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-[var(--text-muted)]">Saved answers</dt>
                            <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                              {active._count.answers}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-[var(--text-muted)]">
                              Last saved activity
                            </dt>
                            <dd className="font-semibold text-[var(--text-primary)]">
                              {lastSaved ? formatDateTime(lastSaved) : "—"}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-[var(--text-muted)]">Remaining time</dt>
                            <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                              {isExpired
                                ? "00:00 (Expired)"
                                : formatRemaining(active.deadlineAt, now)}
                            </dd>
                          </div>
                        </dl>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <Badge
                        tone={
                          active
                            ? isExpired
                              ? "danger"
                              : "warning"
                            : q.attempts.length > 0
                              ? "success"
                              : "info"
                        }
                      >
                        {active
                          ? isExpired
                            ? "Expired — Pending Auto-Submission"
                            : isInterrupted
                              ? "Interrupted — Recovery Available"
                              : "In progress"
                          : q.attempts.length > 0
                            ? "Submitted"
                            : "Available"}
                      </Badge>

                      {active && !isExpired ? (
                        <Link
                          href={`/student/quizzes/${q.id}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Resume Quiz</span>
                        </Link>
                      ) : !active ? (
                        <Link
                          href={`/student/quizzes/${q.id}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
                        >
                          <span>{q.attempts.length > 0 ? "View details" : "Open quiz"}</span>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
