import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileQuestion,
  Plus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { InstructorQuizzesTable } from "@/components/teach/instructor-quizzes-table";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function InstructorDashboardPage() {
  const session = await requirePageRole(["INSTRUCTOR"]);

  const [assignments, quizzes, pendingManualGrading] = await Promise.all([
    db.teachingAssignment.findMany({
      where: { instructorId: session.user.id, section: { archivedAt: null } },
      select: {
        id: true,
        section: {
          select: {
            code: true,
            name: true,
            term: { select: { name: true } },
            _count: { select: { enrollments: true } },
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                department: { select: { name: true, colorHex: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.quiz.findMany({
      where: { creatorId: session.user.id, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        course: { select: { code: true } },
        _count: { select: { attempts: true } },
        approvals: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { comment: true },
        },
      },
    }),
    db.result.count({
      where: {
        needsManualGrad: true,
        quiz: { creatorId: session.user.id, archivedAt: null },
      },
    }),
  ]);

  const submittedCount = quizzes.filter((q) => q.status === "SUBMITTED").length;
  const activeCount = quizzes.filter(
    (q) => q.status === "APPROVED" || q.status === "PUBLISHED",
  ).length;
  const firstName = session.user.fullName.trim().split(/\s+/)[0] ?? session.user.fullName;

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
      breadcrumbs={[{ label: "Instructor" }, { label: "Dashboard" }]}
    >
      <div className="space-y-6">
        {/* Welcome Hero Card */}
        <section className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-6 py-5">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Welcome back, {firstName}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Track quiz approvals, manage your question bank, and monitor live exams.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/teach/questions"
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <FileQuestion className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Question bank</span>
              </Link>
              <Link
                href="/teach/quizzes/new"
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:opacity-95"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Quiz</span>
              </Link>
            </div>
          </div>

          <dl className="grid gap-3 px-6 py-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Assigned sections</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {assignments.length}
                </dd>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Awaiting approval</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {submittedCount}
                </dd>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">
                  Approved / Published
                </dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {activeCount}
                </dd>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Pending grading</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--brand-primary)]">
                  {pendingManualGrading}
                </dd>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
          </dl>
        </section>

        {/* Quizzes & Approval Status (with filters & search) */}
        <section className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            My quizzes &amp; approval status
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Filter by status or search to quickly open Edit, Monitor, Grading, or Results.
          </p>
          <InstructorQuizzesTable
            quizzes={quizzes.map((q) => ({
              id: q.id,
              title: q.title,
              status: q.status,
              courseCode: q.course.code,
              attemptCount: q._count.attempts,
              lastComment: q.approvals[0]?.comment ?? null,
            }))}
          />
        </section>

        {/* Assigned Courses */}
        <section className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Assigned courses
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Courses and sections assigned to your account.
              </p>
            </div>
            <Link
              href="/teach/questions"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              <span>Question bank</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {assignments.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-10 text-center">
              <BookOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No courses assigned yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Once an administrator assigns you to a course section, it will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--brand-primary)]"
                >
                  <div
                    className="h-2 w-full"
                    style={{ backgroundColor: a.section.course.department.colorHex }}
                  />
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs font-semibold text-[var(--brand-primary)]">
                        {a.section.course.code} &middot; {a.section.code}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                        <Users
                          className="h-3.5 w-3.5 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                        {a.section._count.enrollments}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      {a.section.course.title}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {a.section.course.department.name}
                    </p>
                    <p className="mt-3 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                      {a.section.term.name}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
