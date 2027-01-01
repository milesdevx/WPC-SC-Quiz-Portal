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
          quiz: { select: { courseId: true } },
        },
      }),
    ]);

  const unfinishedByCourse = new Map<string, number>();
  for (const ua of unfinishedAttempts) {
    unfinishedByCourse.set(ua.quiz.courseId, (unfinishedByCourse.get(ua.quiz.courseId) ?? 0) + 1);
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
      <div className="space-y-6">
        {/* Welcome & Academic Profile */}
        <section className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  Welcome back, {firstName}
                </h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Building2
                      className="h-3.5 w-3.5 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    {campusName}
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
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand-primary)]">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                {divisionShort} Program
              </span>
            </div>
          </div>

          <dl className="grid gap-4 px-6 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Student ID</dt>
              <dd className="mt-0.5 truncate font-semibold tabular-nums text-[var(--text-primary)]">
                {profile?.studentId ?? session.user.studentId ?? "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Department</dt>
              <dd className="mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                {profile?.department?.name ?? "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Program</dt>
              <dd className="mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                {profile?.program?.name ?? "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Academic Term</dt>
              <dd className="mt-0.5 truncate font-semibold text-[var(--text-primary)]">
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
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
              <span>Enrolled courses</span>
              <BookOpen className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {enrollments.length}
            </p>
          </div>

          <Link
            href="/student/quizzes"
            className="group rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--brand-primary)]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
              <span>Active quizzes</span>
              <ClipboardList
                className="h-4 w-4 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {upcomingQuizzes.length}
            </p>
          </Link>

          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
              <span>Submitted exams</span>
              <CheckCircle2
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {completedAttempts}
            </p>
          </div>

          <Link
            href="/student/results"
            className="group rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--brand-primary)]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
              <span>Released results</span>
              <Award className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {releasedResults}
            </p>
          </Link>
        </section>

        {/* Upcoming Examinations */}
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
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
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              <span>All quizzes</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {upcomingQuizzes.length === 0 ? (
            <div className="mt-4 flex items-center gap-3 rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-6 text-sm text-[var(--text-secondary)]">
              <Clock className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>No upcoming quizzes scheduled right now.</span>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
              {upcomingQuizzes.map((quiz) => (
                <li
                  key={quiz.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{quiz.title}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      <span className="font-mono">{quiz.course.code}</span> &middot;{" "}
                      {quiz.durationMinutes} min &middot; Closes{" "}
                      {quiz.closeAt.toLocaleString("en-ET", { timeZone: "Africa/Nairobi" })}
                    </p>
                  </div>
                  <Link
                    href={`/student/quizzes/${quiz.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-3.5 text-xs font-medium text-white hover:opacity-95"
                  >
                    <span>Open quiz</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Enrolled Courses */}
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">My courses</h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Enrolled courses within your academic division.
              </p>
            </div>
          </div>

          {enrollments.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
              <BookOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No enrolled courses yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Ask your department administrator to enroll you in a course section.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {enrollments.map((e) => {
                const pendingCount = unfinishedByCourse.get(e.section.course.id) ?? 0;
                return (
                  <Link
                    key={e.id}
                    href={`/student/quizzes?courseId=${encodeURIComponent(e.section.course.id)}`}
                    className="group overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--brand-primary)]"
                  >
                    <div
                      className="h-2 w-full"
                      style={{ backgroundColor: e.section.course.department.colorHex }}
                    />
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono text-xs font-medium text-[var(--text-muted)]">
                          {e.section.course.code} &middot; {e.section.code}
                        </p>
                        <div className="flex items-center gap-1.5">
                          {pendingCount > 0 ? (
                            <Badge tone="warning">{pendingCount} unfinished</Badge>
                          ) : null}
                          {e.section.course.division ? (
                            <Badge
                              tone={
                                e.section.course.division.code === "DEGREE" ? "info" : "neutral"
                              }
                            >
                              {e.section.course.division.shortName}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)]">
                        {e.section.course.title}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {e.section.course.department.name}
                      </p>
                      <p className="mt-3 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                        {e.section.term.name} &middot; {e.section.course.creditHours} credits
                      </p>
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
