import { HeadApprovalsPanel } from "@/components/head/approvals-panel";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HeadApprovalsPage() {
  const session = await requirePageRole(["DEPT_HEAD"]);
  const quizzes = session.user.departmentId
    ? await db.quiz.findMany({
        where: {
          course: { departmentId: session.user.departmentId },
          status: "SUBMITTED",
          archivedAt: null,
        },
        orderBy: { updatedAt: "asc" },
        select: {
          id: true,
          title: true,
          status: true,
          durationMinutes: true,
          course: { select: { code: true } },
          creator: { select: { fullName: true } },
          _count: { select: { questions: true } },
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
      breadcrumbs={[{ label: "Department Head", href: "/head" }, { label: "Approvals" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Quiz approvals</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Review submitted quizzes from your department before they can be published.
        </p>
        <HeadApprovalsPanel
          quizzes={quizzes.map((q) => ({
            id: q.id,
            title: q.title,
            status: q.status,
            courseCode: q.course.code,
            creatorName: q.creator.fullName,
            durationMinutes: q.durationMinutes,
            questionCount: q._count.questions,
          }))}
        />
      </div>
    </AppShell>
  );
}
