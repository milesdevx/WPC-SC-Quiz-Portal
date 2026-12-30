import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { divisionPrismaFilter, hasGlobalDivisionAccess } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ division?: string }>;
}) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const sp = await searchParams;
  const isGlobal = hasGlobalDivisionAccess(session.user);
  const selectedCode = isGlobal ? (sp.division?.toUpperCase() ?? "ALL") : null;

  const divisions = await db.academicDivision.findMany({
    where: { archivedAt: null, isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, shortName: true, name: true },
  });

  const diplomaDiv = divisions.find((d) => d.code === "DIPLOMA") ?? null;
  const degreeDiv = divisions.find((d) => d.code === "DEGREE") ?? null;

  const requestedDivId =
    selectedCode && selectedCode !== "ALL"
      ? (divisions.find((d) => d.code === selectedCode)?.id ?? null)
      : null;

  const scopeFilter = divisionPrismaFilter(session.user, requestedDivId);

  const [
    userCount,
    pendingCount,
    deptCount,
    courseCount,
    activeExamCount,
    diplomaStudents,
    degreeStudents,
    diplomaInstructors,
    degreeInstructors,
  ] = await Promise.all([
    db.user.count({ where: { archivedAt: null, ...scopeFilter } }),
    db.user.count({ where: { status: "PENDING_APPROVAL", archivedAt: null, ...scopeFilter } }),
    db.department.count({ where: { archivedAt: null, ...scopeFilter } }),
    db.course.count({ where: { archivedAt: null, ...scopeFilter } }),
    db.quiz.count({
      where: {
        archivedAt: null,
        status: "PUBLISHED",
        course: { ...scopeFilter },
      },
    }),
    isGlobal && diplomaDiv
      ? db.user.count({
          where: { archivedAt: null, role: "STUDENT", divisionId: diplomaDiv.id },
        })
      : Promise.resolve(0),
    isGlobal && degreeDiv
      ? db.user.count({
          where: { archivedAt: null, role: "STUDENT", divisionId: degreeDiv.id },
        })
      : Promise.resolve(0),
    isGlobal && diplomaDiv
      ? db.user.count({
          where: { archivedAt: null, role: "INSTRUCTOR", divisionId: diplomaDiv.id },
        })
      : Promise.resolve(0),
    isGlobal && degreeDiv
      ? db.user.count({
          where: { archivedAt: null, role: "INSTRUCTOR", divisionId: degreeDiv.id },
        })
      : Promise.resolve(0),
  ]);

  const activeScopeLabel = isGlobal
    ? selectedCode === "DIPLOMA"
      ? "Diploma Program (Main Campus)"
      : selectedCode === "DEGREE"
        ? "Degree Program (Satellite Campus)"
        : "All Programs"
    : session.user.divisionName
      ? `${session.user.divisionName} Program (${session.user.campusName ?? "Assigned Campus"})`
      : "No program assigned";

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
      breadcrumbs={[{ label: "Administration" }, { label: "Dashboard" }]}
    >
      <div className="space-y-6">
        <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                Administration dashboard
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Scope:{" "}
                <span className="font-medium text-[var(--text-primary)]">{activeScopeLabel}</span>
              </p>
            </div>

            {isGlobal ? (
              <nav aria-label="Program selector" className="flex items-center gap-1.5">
                {[
                  { label: "All Programs", value: "ALL", href: "/admin" },
                  { label: "Diploma", value: "DIPLOMA", href: "/admin?division=DIPLOMA" },
                  { label: "Degree", value: "DEGREE", href: "/admin?division=DEGREE" },
                ].map((tab) => {
                  const active = (selectedCode ?? "ALL") === tab.value;
                  return (
                    <Link
                      key={tab.value}
                      href={tab.href}
                      className={`rounded-[8px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                      }`}
                    >
                      {tab.label}
                    </Link>
                  );
                })}
              </nav>
            ) : null}
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Users</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {userCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Pending approval</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {pendingCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Departments</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {deptCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Courses</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {courseCount}
              </dd>
            </div>
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Active exams</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                {activeExamCount}
              </dd>
            </div>
          </dl>

          {isGlobal ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-primary)]">
                  Program A &middot; Main Campus
                </p>
                <h2 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  Diploma Programs
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Students</dt>
                    <dd className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                      {diplomaStudents}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Instructors</dt>
                    <dd className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                      {diplomaInstructors}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  Program B &middot; Satellite Campus
                </p>
                <h2 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  Degree Programs
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Students</dt>
                    <dd className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                      {degreeStudents}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Instructors</dt>
                    <dd className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                      {degreeInstructors}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}
