import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LiveMonitorClient } from "@/components/teach/live-monitor-client";
import { requirePageRole } from "@/lib/auth/guards";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { getQuizSuspiciousMonitoring } from "@/lib/quiz-review";

export const dynamic = "force-dynamic";

export default async function QuizMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: {
        select: { code: true, title: true, departmentId: true, divisionId: true, campusId: true },
      },
      assignments: { select: { sectionId: true } },
      attempts: {
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          status: true,
          deadlineAt: true,
          submittedAt: true,
          lastActivityAt: true,
          student: { select: { fullName: true, studentId: true } },
          events: {
            orderBy: { occurredAt: "desc" },
            take: 50,
            select: { id: true, eventType: true, occurredAt: true, metadataJson: true },
          },
          _count: { select: { answers: true, events: true } },
        },
      },
    },
  });
  if (!quiz) notFound();

  if (session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(session.user.id, quiz.courseId))) {
      redirect("/forbidden");
    }
  } else if (
    !canAccessAcademicScope(session.user, {
      campusId: quiz.course.campusId,
      divisionId: quiz.course.divisionId,
      departmentId: quiz.course.departmentId,
    })
  ) {
    redirect("/forbidden");
  }

  const [switchCounts, suspiciousMonitoringEnabled] = await Promise.all([
    quiz.attempts.length > 0
      ? db.attemptEvent.groupBy({
          by: ["attemptId"],
          where: {
            attemptId: { in: quiz.attempts.map((a) => a.id) },
            eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] },
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    getQuizSuspiciousMonitoring(db, quiz.id),
  ]);
  const switchMap = new Map(switchCounts.map((s) => [s.attemptId, s._count._all]));

  const courseLabel = `${quiz.course.code} — ${quiz.course.title}`;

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
          label: session.user.role === "INSTRUCTOR" ? "Instructor" : "Monitor",
          href: session.user.role === "INSTRUCTOR" ? "/teach" : "/admin",
        },
        { label: quiz.title, href: `/teach/quizzes/${quiz.id}/preview` },
        { label: "Live monitor" },
      ]}
    >
      <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Live monitor: {quiz.title}
        </h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Real-time Server-Sent Events feed ({courseLabel}). Tab-switch counts are activity signals
          and do not automatically indicate misconduct.
        </p>
        <LiveMonitorClient
          quizId={quiz.id}
          courseLabel={courseLabel}
          quizTitle={quiz.title}
          suspiciousMonitoringEnabled={suspiciousMonitoringEnabled}
          initialAttempts={quiz.attempts.map((a) => ({
            ...a,
            deadlineAt: a.deadlineAt.toISOString(),
            submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
            lastActivityAt: a.lastActivityAt.toISOString(),
            tabSwitchCount: switchMap.get(a.id) ?? 0,
            events: a.events.map((ev) => ({
              id: ev.id,
              eventType: ev.eventType,
              occurredAt: ev.occurredAt.toISOString(),
            })),
          }))}
        />
      </div>
    </AppShell>
  );
}
