import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { canAccessDivision, canManageAccountRole } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function AdminUserDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const { id } = await params;

  if (!uuidSchema.safeParse(id).success) notFound();

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      role: true,
      username: true,
      studentId: true,
      employeeId: true,
      email: true,
      fullName: true,
      status: true,
      hasGlobalAccess: true,
      mustChangePassword: true,
      failedLoginCount: true,
      lockedUntil: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      divisionId: true,
      division: { select: { code: true, shortName: true, name: true } },
      campus: { select: { code: true, name: true } },
      department: { select: { code: true, name: true } },
      program: { select: { code: true, name: true } },
      level: { select: { name: true } },
      enrollments: {
        take: 25,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          section: {
            select: {
              code: true,
              name: true,
              term: { select: { code: true, name: true } },
              course: { select: { code: true, title: true } },
            },
          },
        },
      },
      teachingAssignments: {
        take: 25,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          isPrimary: true,
          section: {
            select: {
              code: true,
              name: true,
              term: { select: { code: true, name: true } },
              course: { select: { code: true, title: true } },
            },
          },
        },
      },
      attempts: {
        take: 15,
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          quiz: { select: { title: true, course: { select: { code: true } } } },
        },
      },
      results: {
        take: 15,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          totalScore: true,
          maxScore: true,
          percentage: true,
          passed: true,
          releasedAt: true,
          quiz: { select: { title: true } },
        },
      },
    },
  });

  if (!user) notFound();

  if (!canManageAccountRole(session.user.role, user.role)) {
    redirect("/forbidden");
  }
  if (user.divisionId && !canAccessDivision(session.user, user.divisionId)) {
    redirect("/forbidden");
  }

  const activeSessions = await db.session.count({
    where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
  });

  const isLocked = user.lockedUntil !== null && user.lockedUntil.getTime() > Date.now();
  const fmtDate = (d: Date | null) =>
    d ? d.toLocaleString("en-ET", { timeZone: "Africa/Nairobi" }) : "—";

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
        { label: "Administration", href: "/admin" },
        { label: "Users", href: "/admin/users" },
        { label: user.fullName },
      ]}
    >
      <div className="space-y-6">
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link
                href="/admin/users"
                className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to users
              </Link>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">{user.fullName}</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                {roleLabel(user.role)}
                {user.role === "ADMIN" && user.hasGlobalAccess ? " (Global)" : ""}
              </p>
            </div>
            <div>
              {isLocked ? (
                <Badge tone="danger">Locked</Badge>
              ) : user.status === "ACTIVE" ? (
                <Badge tone="success">Active</Badge>
              ) : user.status === "PENDING_APPROVAL" ? (
                <Badge tone="warning">Pending approval</Badge>
              ) : (
                <Badge tone="neutral">Inactive</Badge>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-3">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Personal information
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Username</dt>
                  <dd className="font-medium text-[var(--text-primary)]">{user.username ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Email</dt>
                  <dd className="font-medium text-[var(--text-primary)]">{user.email ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Student ID</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.studentId ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Staff / Employee ID</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.employeeId ?? "—"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Academic assignment
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Division</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.role === "SUPERADMIN" ? "Global" : (user.division?.shortName ?? "—")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Campus</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.role === "SUPERADMIN" ? "Global" : (user.campus?.name ?? "—")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Department</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.department ? `${user.department.name} (${user.department.code})` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Program / Level</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {user.program ? user.program.name : "—"}
                    {user.level ? ` · ${user.level.name}` : ""}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                System information
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Active sessions</dt>
                  <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                    {activeSessions}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Failed login attempts</dt>
                  <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                    {user.failedLoginCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Last login</dt>
                  <dd className="text-xs text-[var(--text-primary)]">
                    {fmtDate(user.lastLoginAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-muted)]">Created / Updated</dt>
                  <dd className="text-xs text-[var(--text-primary)]">
                    {fmtDate(user.createdAt)} / {fmtDate(user.updatedAt)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {user.teachingAssignments.length > 0 ? (
          <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Assigned teaching sections ({user.teachingAssignments.length})
            </h2>
            <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-sm">
              {user.teachingAssignments.map((ta) => (
                <li key={ta.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span className="font-medium text-[var(--text-primary)]">
                    {ta.section.course.code} &mdash; {ta.section.course.title}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {ta.section.code} ({ta.section.term.code})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {user.enrollments.length > 0 ? (
          <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Enrolled course sections ({user.enrollments.length})
            </h2>
            <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-sm">
              {user.enrollments.map((en) => (
                <li key={en.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span className="font-medium text-[var(--text-primary)]">
                    {en.section.course.code} &mdash; {en.section.course.title}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {en.section.code} ({en.section.term.code})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {user.attempts.length > 0 || user.results.length > 0 ? (
          <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Examination history ({user.attempts.length})
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Quiz</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Started</th>
                    <th className="py-2">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {user.attempts.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                        {a.quiz.course.code} &middot; {a.quiz.title}
                      </td>
                      <td className="py-2 pr-3 text-xs">{a.status}</td>
                      <td className="py-2 pr-3 text-xs text-[var(--text-secondary)]">
                        {fmtDate(a.startedAt)}
                      </td>
                      <td className="py-2 text-xs text-[var(--text-secondary)]">
                        {fmtDate(a.submittedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
