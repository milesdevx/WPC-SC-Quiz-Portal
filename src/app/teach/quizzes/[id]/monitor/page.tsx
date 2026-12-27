import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LiveMonitorClient } from "@/components/teach/live-monitor-client";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

export const dynamic = "force-dynamic";

export default async function QuizMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageRole(["INSTRUCTOR", "DEPT_HEAD"]);
  const { id } = await params;

  const quiz = await db.quiz.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { code: true, departmentId: true } },
      assignments: { select: { sectionId: true } },
      attempts: {
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          status: true,
          deadlineAt: true,
          submittedAt: true,
          student: { select: { fullName: true, studentId: true } },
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
  } else if (quiz.course.departmentId !== session.user.departmentId) {
    redirect("/forbidden");
  }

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
        { label: "Live monitor" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Live monitor: {quiz.title}
        </h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Real-time Server-Sent Events feed ({quiz.course.code}).
        </p>
        <LiveMonitorClient
          quizId={quiz.id}
          initialAttempts={quiz.attempts.map((a) => ({
            ...a,
            deadlineAt: a.deadlineAt.toISOString(),
            submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
          }))}
        />
      </div>
    </AppShell>
  );
}
