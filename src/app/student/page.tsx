import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  GraduationCap,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const session = await requirePageRole(["STUDENT"]);
  const now = new Date();

  const [profile, enrollments, completedAttempts, releasedResults, unfinishedAttempts] =
    await Promise.all([
      db.user.findUnique({
        where: { id: session.user.id },
        select: {
          studentId: true,
          division: { select: { shortName: true, code: true } },
          campus: { select: { name: true } },
          department: { select: { name: true } },
          program: { select: { name: true } },
          level: { select: { name: true } },
        },
      }),
      db.enrollment.findMany({
        where: { studentId: session.user.id },
        select: {
          id: true,
          section: {
            select: {
              id: true,
              code: true,
              name: true,
              term: { select: { name: true } },
              course: {
                select: {
                  id: true,
                  code: true,
                  title: true,
                  creditHours: true,
                  division: { select: { shortName: true, code: true } },
                  department: { select: { name: true, colorHex: true } },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.attempt.count({
        where: {
          studentId: session.user.id,
          status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "FORCE_SUBMITTED"] },
        },
      }),
      db.result.count({
        where: {
          studentId: session.user.id,
          releasedAt: { not: null },
        },
      }),
      db.attempt.findMany({
        where: {
          studentId: session.user.id,
          status: "IN_PROGRESS",
        },
        select: {
          id: true,
          quizId: true,
          quiz: { select: { courseId: true } },
        },
      }),
    ]);

  const unfinishedByCourse = new Map<string, number>();
  const unfinishedQuizIds = new Set<string>();
  for (const ua of unfinishedAttempts) {
    unfinishedByCourse.set(ua.quiz.courseId, (unfinishedByCourse.get(ua.quiz.courseId) ?? 0) + 1);
    unfinishedQuizIds.add(ua.quizId);
  }

  const sectionIds = enrollments.map((e) => e.section.id);
  const upcomingQuizzes =
    sectionIds.length > 0
      ? await db.quiz.findMany({
          where: {
            archivedAt: null,
            status: "PUBLISHED",
            closeAt: { gte: now },
            assignments: { some: { sectionId: { in: sectionIds } } },
          },
          orderBy: { openAt: "asc" },
          take: 5,
          select: {
            id: true,
            title: true,
            openAt: true,
            closeAt: true,
            durationMinutes: true,
            course: { select: { code: true, title: true } },
          },
        })
      : [];

  const firstName = session.user.fullName.trim().split(/\s+/)[0] ?? session.user.fullName;
  const initials =
    session.user.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase() || "S";
  const divisionShort = profile?.division?.shortName ?? "Diploma";
  const campusName = profile?.campus?.name ?? "Main Campus, Wolkite";
  const termName = profile?.level?.name ?? enrollments[0]?.section.term.name ?? "—";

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
      breadcrumbs={[{ label: "Student" }, { label: "Dashboard" }]}
    >
      <div className="space-y-5">
        {/* Welcome & Academic Profile */}
        <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          <div className="h-1.5 w-full bg-[var(--brand-primary)]" />
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/45 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-sm font-bold text-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/15">
                  {initials}
                </div>
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                    Welcome back, {firstName}
                  </h1>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <Building2
                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      {campusName}
                    </span>
                    <span className="text-[var(--border-strong)]" aria-hidden="true">
                      &middot;
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays
                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      {termName}
                    </span>
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand-primary)]">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                {divisionShort} Program
              </span>
            </div>
          </div>

          <dl className="grid gap-4 px-5 py-4 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:divide-x lg:divide-[var(--border-subtle)]">
            <div className="min-w-0">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Student ID
              </dt>
              <dd className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {profile?.studentId ?? session.user.studentId ?? "—"}
              </dd>
            </div>
            <div className="min-w-0 lg:pl-4">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Department
              </dt>
              <dd className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                {profile?.department?.name ?? "—"}
              </dd>
            </div>
            <div className="min-w-0 lg:pl-4">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Program
              </dt>
              <dd className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                {profile?.program?.name ?? "—"}
              </dd>
            </div>
            <div className="min-w-0 lg:pl-4">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Academic Term
              </dt>
              <dd className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                {termName}
              </dd>
            </div>
          </dl>
        </section>

        {/* Quick Stats */}
        <section
          aria-label="Overview statistics"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <a
            href="#my-courses"
            className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs transition-colors hover:border-[var(--brand-primary)]/60"
          >
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">Enrolled courses</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {enrollments.length}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
          </a>

          <Link
            href="/student/quizzes"
            className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs transition-colors hover:border-[var(--brand-primary)]/60"
          >
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">Active quizzes</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {upcomingQuizzes.length}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-amber-50 text-amber-600">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
          </Link>

          <div className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">Submitted exams</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {completedAttempts}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>

          <Link
            href="/student/results"
            className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs transition-colors hover:border-[var(--brand-primary)]/60"
          >
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">Released results</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {releasedResults}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <Award className="h-5 w-5" aria-hidden="true" />
            </span>
          </Link>
        </section>

        {/* Upcoming Examinations */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Upcoming examinations
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Published quizzes assigned to your enrolled sections.
              </p>
            </div>
            <Link
              href="/student/quizzes"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 py-1.5 text-xs font-medium text-[var(--brand-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]"
            >
              <span>All quizzes</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {upcomingQuizzes.length === 0 ? (
            <div className="mt-4 flex items-center gap-3 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-6 text-sm text-[var(--text-secondary)]">
              <Clock className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>No upcoming quizzes scheduled right now.</span>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {upcomingQuizzes.map((quiz) => {
                const hasUnfinished = unfinishedQuizIds.has(quiz.id);
                return (
                  <li
                    key={quiz.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5 transition-colors hover:border-[var(--brand-primary)]/40"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] ${
                          hasUnfinished
                            ? "bg-amber-50 text-amber-600"
                            : "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                        }`}
                      >
                        <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[var(--text-primary)]">
                            {quiz.title}
                          </p>
                          {hasUnfinished ? (
                            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              In progress
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                          <span className="font-mono font-medium text-[var(--text-primary)]">
                            {quiz.course.code}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock
                              className="h-3 w-3 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                            {quiz.durationMinutes} min
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span>
                            Closes{" "}
                            {quiz.closeAt.toLocaleString("en-ET", { timeZone: "Africa/Nairobi" })}
                          </span>
                        </p>
                      </div>
                    </div>
                    <Link
                      href={`/student/quizzes/${quiz.id}`}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-95"
                    >
                      <span>{hasUnfinished ? "Continue / View" : "Open quiz"}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Enrolled Courses */}
        <section
          id="my-courses"
          className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">My courses</h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Enrolled courses within your academic division.
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
              {enrollments.length} {enrollments.length === 1 ? "course" : "courses"}
            </span>
          </div>

          {enrollments.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
              <BookOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No enrolled courses yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Ask your department administrator to enroll you in a course section.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {enrollments.map((e) => {
                const pendingCount = unfinishedByCourse.get(e.section.course.id) ?? 0;
                return (
                  <Link
                    key={e.id}
                    href={`/student/quizzes?courseId=${encodeURIComponent(e.section.course.id)}`}
                    className="group flex flex-col overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs transition-all hover:border-[var(--brand-primary)] hover:shadow-sm"
                  >
                    <div
                      className="h-1.5 w-full"
                      style={{ backgroundColor: e.section.course.department.colorHex }}
                    />
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate whitespace-nowrap font-mono text-xs font-semibold text-[var(--text-muted)]">
                          {e.section.course.code} &middot; {e.section.code}
                        </p>
                        {e.section.course.division ? (
                          <Badge
                            tone={e.section.course.division.code === "DEGREE" ? "info" : "neutral"}
                          >
                            <span className="whitespace-nowrap">
                              {e.section.course.division.shortName}
                            </span>
                          </Badge>
                        ) : null}
                      </div>

                      <p className="mt-2.5 text-base font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--brand-primary)]">
                        {e.section.course.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {e.section.course.department.name}
                      </p>

                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 mt-4">
                        <span className="whitespace-nowrap text-[11px] font-medium text-[var(--text-muted)]">
                          {e.section.term.name} &middot; {e.section.course.creditHours} credits
                        </span>
                        {pendingCount > 0 ? (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            {pendingCount} unfinished
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[var(--brand-primary)]">
                            Open course
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
