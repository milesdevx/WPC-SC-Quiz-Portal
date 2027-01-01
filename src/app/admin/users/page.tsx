import { UsersManager } from "@/components/admin/users-manager";
import { AppShell } from "@/components/layout/app-shell";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { requirePageRole } from "@/lib/auth/guards";
import {
  divisionPrismaFilter,
  getAllowedDivisionIds,
  getDeptHeadDepartmentIds,
} from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    role?: string;
    status?: string;
    divisionId?: string;
    campusId?: string;
    departmentId?: string;
    programId?: string;
    page?: string;
  }>;
}) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  const isDeptHead = session.user.role === "DEPT_HEAD";
  const deptHeadDeptIds = isDeptHead ? getDeptHeadDepartmentIds(session.user) : [];
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const roleParam = sp.role ?? "";
  const statusParam = sp.status ?? "";
  const divisionParam = sp.divisionId?.trim() || "";
  const campusParam = sp.campusId?.trim() || "";
  const departmentParam = sp.departmentId?.trim() || "";
  const programParam = sp.programId?.trim() || "";
  const page = Math.max(1, Number(sp.page ?? "1"));
  const pageSize = 20;

  const validRoles = isDeptHead
    ? ["INSTRUCTOR", "STUDENT"]
    : ["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"];
  const validStatuses = ["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"];

  const allowedDivIds = getAllowedDivisionIds(session.user);
  const baseScopeFilter = isDeptHead
    ? {
        departmentId: { in: deptHeadDeptIds },
        role: { in: ["INSTRUCTOR", "STUDENT"] as Role[] },
      }
    : divisionPrismaFilter(session.user);
  const scopeFilter = isDeptHead
    ? {
        departmentId: {
          in:
            departmentParam && deptHeadDeptIds.includes(departmentParam)
              ? [departmentParam]
              : deptHeadDeptIds,
        },
        role: {
          in: (validRoles.includes(roleParam) ? [roleParam] : ["INSTRUCTOR", "STUDENT"]) as Role[],
        },
      }
    : divisionPrismaFilter(session.user, divisionParam || null);
  const now = new Date();

  const where = {
    archivedAt: null,
    ...scopeFilter,
    ...(campusParam ? { campusId: campusParam } : {}),
    ...(!isDeptHead && departmentParam ? { departmentId: departmentParam } : {}),
    ...(programParam ? { programId: programParam } : {}),
    ...(!isDeptHead && validRoles.includes(roleParam) ? { role: roleParam as Role } : {}),
    ...(validStatuses.includes(statusParam) ? { status: statusParam as UserStatus } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { username: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { studentId: { contains: q, mode: "insensitive" as const } },
            { employeeId: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [
    users,
    total,
    statTotal,
    statActive,
    statSuspended,
    statLocked,
    statPending,
    divisions,
    campuses,
    departments,
    programs,
    levels,
  ] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        role: true,
        username: true,
        studentId: true,
        employeeId: true,
        email: true,
        fullName: true,
        gender: true,
        status: true,
        hasGlobalAccess: true,
        lockedUntil: true,
        division: { select: { id: true, code: true, shortName: true } },
        campus: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
        headedDepartments: {
          where: { archivedAt: null },
          select: { id: true, code: true, name: true },
        },
        program: { select: { id: true, code: true, name: true } },
        level: { select: { id: true, name: true } },
      },
    }),
    db.user.count({ where }),
    db.user.count({ where: { archivedAt: null, ...baseScopeFilter } }),
    db.user.count({ where: { archivedAt: null, status: "ACTIVE", ...baseScopeFilter } }),
    db.user.count({ where: { archivedAt: null, status: "SUSPENDED", ...baseScopeFilter } }),
    db.user.count({
      where: { archivedAt: null, lockedUntil: { gt: now }, ...baseScopeFilter },
    }),
    db.user.count({
      where: { archivedAt: null, status: "PENDING_APPROVAL", ...baseScopeFilter },
    }),
    db.academicDivision.findMany({
      where: {
        archivedAt: null,
        isActive: true,
        ...(allowedDivIds === null ? {} : { id: { in: allowedDivIds } }),
      },
      orderBy: { code: "asc" },
      select: { id: true, code: true, shortName: true, name: true },
    }),
    db.campus.findMany({
      where: {
        archivedAt: null,
        isActive: true,
        ...(allowedDivIds === null ? {} : { divisionId: { in: allowedDivIds } }),
      },
      orderBy: { code: "asc" },
      select: { id: true, divisionId: true, code: true, name: true },
    }),
    db.department.findMany({
      where: {
        archivedAt: null,
        ...(isDeptHead
          ? { id: { in: deptHeadDeptIds } }
          : allowedDivIds === null
            ? {}
            : { divisionId: { in: allowedDivIds } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, divisionId: true, code: true, name: true },
    }),
    db.program.findMany({
      where: {
        archivedAt: null,
        ...(isDeptHead
          ? { departmentId: { in: deptHeadDeptIds } }
          : allowedDivIds === null
            ? {}
            : { divisionId: { in: allowedDivIds } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, divisionId: true, departmentId: true, code: true, name: true },
    }),
    db.level.findMany({
      where: { archivedAt: null },
      orderBy: [{ rank: "asc" }, { name: "asc" }],
      select: { id: true, programId: true, name: true },
    }),
  ]);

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
          label: isDeptHead ? "Department Head" : "Administration",
          href: isDeptHead ? "/head" : "/admin",
        },
        { label: "Users" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <UsersManager
          initialUsers={users.map((u) => ({
            ...u,
            lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
          }))}
          stats={{
            total: statTotal,
            active: statActive,
            suspended: statSuspended,
            locked: statLocked,
            pending: statPending,
          }}
          divisions={divisions}
          campuses={campuses}
          departments={departments}
          programs={programs}
          levels={levels}
          total={total}
          page={page}
          pageSize={pageSize}
          initialQuery={q}
          initialRole={roleParam}
          initialStatus={statusParam}
          initialDivisionId={divisionParam}
          initialCampusId={campusParam}
          initialDepartmentId={departmentParam}
          initialProgramId={programParam}
          actorId={session.user.id}
          actorRole={session.user.role}
        />
      </div>
    </AppShell>
  );
}
