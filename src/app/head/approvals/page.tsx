import { ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { HeadApprovalsPanel } from "@/components/head/approvals-panel";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HeadApprovalsPage() {
  const session = await requirePageRole(["DEPT_HEAD"]);
  const deptIds = getDeptHeadDepartmentIds(session.user);

  const [quizzes, recentApprovals] =
    deptIds.length > 0
      ? await Promise.all([
          db.quiz.findMany({
            where: {
              course: { departmentId: { in: deptIds } },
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
          }),
          db.quizApproval.findMany({
            where: {
              quiz: { course: { departmentId: { in: deptIds } }, archivedAt: null },
              decision: { in: ["APPROVED", "REJECTED", "PUBLISHED", "CLOSED"] },
            },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
              decision: true,
              comment: true,
              createdAt: true,
              reviewer: { select: { fullName: true } },
              quiz: {
                select: {
                  id: true,
                  title: true,
                  course: { select: { code: true } },
                },
              },
            },
          }),
        ])
      : [[], []];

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
      <div className="space-y-6">
        {/* Pending Queue */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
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
        </section>

        {/* Recent Approvals History */}
        <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-6 py-4">
            <History className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Recent approvals</h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2.5 pl-6 pr-3">Quiz</th>
                  <th className="py-2.5 pr-3">Course</th>
                  <th className="py-2.5 pr-3">Decision</th>
                  <th className="py-2.5 pr-3">Reviewed by</th>
                  <th className="py-2.5 pr-3">Comment</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-6 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {recentApprovals.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[var(--bg-muted)]/40">
                    <td className="py-3 pl-6 pr-3 font-medium text-[var(--text-primary)]">
                      {item.quiz.title}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                      {item.quiz.course.code}
                    </td>
                    <td className="py-3 pr-3">
                      <Badge
                        tone={
                          item.decision === "APPROVED" || item.decision === "PUBLISHED"
                            ? "success"
                            : item.decision === "REJECTED"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {item.decision}
                      </Badge>
                    </td>
                    <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                      {item.reviewer.fullName}
                    </td>
                    <td className="max-w-xs truncate py-3 pr-3 text-xs text-[var(--text-secondary)]">
                      {item.comment || "—"}
                    </td>
                    <td className="py-3 pr-3 text-xs tabular-nums text-[var(--text-muted)]">
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: COLLEGE_INFO.timezone,
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(item.createdAt)}
                    </td>
                    <td className="py-3 pr-6 text-right">
                      <Link
                        href={`/teach/quizzes/${item.quiz.id}/preview`}
                        className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--brand-primary)] hover:bg-[var(--brand-primary-soft)]"
                      >
                        <span>View</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {recentApprovals.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[var(--text-muted)]">
                      No approval history yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
