import {
  Activity,
  ArrowRight,
  Building2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  LayoutDashboard,
  Library,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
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
  const isSuper = session.user.role === "SUPERADMIN";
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

  const kpis = [
    {
      label: "Users",
      value: userCount,
      href: "/admin/users",
      icon: Users,
      tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
    {
      label: "Pending approval",
      value: pendingCount,
      href: "/admin/users?status=PENDING_APPROVAL",
      icon: Clock,
      tone:
        pendingCount > 0
          ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
          : "bg-[var(--bg-muted)] text-[var(--text-muted)]",
    },
    {
      label: "Departments",
      value: deptCount,
      href: "/admin/academic?tab=departments",
      icon: Building2,
      tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
    {
      label: "Courses",
      value: courseCount,
      href: "/admin/academic?tab=courses",
      icon: Library,
      tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
    {
      label: "Active exams",
      value: activeExamCount,
      href: "/admin/academic?tab=sections",
      icon: ClipboardCheck,
      tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
  ];

  const quickActions = [
    {
      title: "User Management",
      desc: "Create, edit, import, and manage staff and student accounts.",
      href: "/admin/users",
      icon: Users,
      tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
    {
      title: "Academic Management",
      desc: "Configure departments, study programs, courses, terms, and rosters.",
      href: "/admin/academic",
      icon: GraduationCap,
      tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
    ...(isSuper
      ? [
          {
            title: "System Settings",
            desc: "Manage self-registration and SUPERADMIN portal controls.",
            href: "/super/settings",
            icon: Settings,
            tone: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
          },
          {
            title: "System Health",
            desc: "Monitor database latency, runtime memory, and active load.",
            href: "/super/health",
            icon: Activity,
            tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
          },
        ]
      : []),
  ];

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
        {/* Header & KPI Strip */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                    Administration dashboard
                  </h1>
                  <Badge tone="info">{activeScopeLabel}</Badge>
                </div>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Overview of accounts, academic structure, and active examinations.
                </p>
              </div>
            </div>

            {isGlobal ? (
              <nav
                aria-label="Program selector"
                className="inline-flex rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-1"
              >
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
                      className={`rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-[var(--brand-primary)] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {tab.label}
                    </Link>
                  );
                })}
              </nav>
            ) : null}
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {kpis.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className="group flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5 transition-all hover:border-[var(--brand-primary)]/40 hover:bg-[var(--bg-surface)] hover:shadow-xs"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${item.tone}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-xs font-medium text-[var(--text-muted)]">
                      {item.label}
                    </dt>
                    <dd className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {item.value.toLocaleString()}
                    </dd>
                  </div>
                </Link>
              );
            })}
          </dl>
        </section>

        {/* Dual Program Breakdown (Global Admins) */}
        {isGlobal ? (
          <div className="grid gap-4 md:grid-cols-2">
            <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
              <div className="h-1.5 w-full bg-[var(--brand-primary)]" />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-primary)]">
                      Main Campus
                    </p>
                    <h2 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                      Diploma Programs
                    </h2>
                  </div>
                  <Link
                    href="/admin?division=DIPLOMA"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
                  >
                    Filter
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3.5 py-2.5">
                    <dt className="text-xs text-[var(--text-muted)]">Students</dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {diplomaStudents}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3.5 py-2.5">
                    <dt className="text-xs text-[var(--text-muted)]">Instructors</dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {diplomaInstructors}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
              <div className="h-1.5 w-full bg-teal-600" />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                      Satellite Campus
                    </p>
                    <h2 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                      Degree Programs
                    </h2>
                  </div>
                  <Link
                    href="/admin?division=DEGREE"
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Filter
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3.5 py-2.5">
                    <dt className="text-xs text-[var(--text-muted)]">Students</dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {degreeStudents}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3.5 py-2.5">
                    <dt className="text-xs text-[var(--text-muted)]">Instructors</dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {degreeInstructors}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
          </div>
        ) : null}

        {/* Quick Actions */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Quick actions</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Jump directly to core administrative workspaces.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group flex items-start gap-3.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 p-4 transition-all hover:border-[var(--brand-primary)]/40 hover:bg-[var(--bg-surface)] hover:shadow-xs"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${action.tone}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)]">
                        {action.title}
                      </p>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--brand-primary)]"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{action.desc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
