import { AcademicHub, type AcademicTab } from "@/components/admin/academic-hub";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import {
  divisionPrismaFilter,
  getAllowedDivisionIds,
  getDeptHeadDepartmentIds,
  hasGlobalDivisionAccess,
} from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const VALID_TABS = new Set<AcademicTab>([
  "departments",
  "programs",
  "courses",
  "sections",
  "terms",
]);

export default async function AdminAcademicPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; deptId?: string }>;
}) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  const sp = await searchParams;
  const initialDeptId = sp.deptId?.trim() || null;
  const rawTab = sp.tab?.toLowerCase() as AcademicTab | undefined;
  const initialTab: AcademicTab =
    rawTab && VALID_TABS.has(rawTab)
      ? rawTab
      : session.user.role === "DEPT_HEAD"
        ? "courses"
        : "departments";

  const isGlobal = hasGlobalDivisionAccess(session.user);
  const allowedDivIds = getAllowedDivisionIds(session.user);
  const scopeFilter = divisionPrismaFilter(session.user);
  const isDeptHead = session.user.role === "DEPT_HEAD";
  const headedIds = isDeptHead ? getDeptHeadDepartmentIds(session.user) : [];
  const deptWhere = isDeptHead
    ? {
        id: {
          in: headedIds.length > 0 ? headedIds : ["00000000-0000-0000-0000-000000000000"],
        },
      }
    : {};
  const courseDeptWhere = isDeptHead
    ? {
        departmentId: {
          in: headedIds.length > 0 ? headedIds : ["00000000-0000-0000-0000-000000000000"],
        },
      }
    : {};

  const [divisions, departments, programs, courses, sections, terms] = await Promise.all([
    db.academicDivision.findMany({
      where: {
        archivedAt: null,
        isActive: true,
        ...(allowedDivIds === null ? {} : { id: { in: allowedDivIds } }),
      },
      orderBy: { code: "asc" },
      select: { id: true, code: true, shortName: true },
    }),
    db.department.findMany({
      where: { archivedAt: null, ...scopeFilter, ...deptWhere },
      orderBy: [{ division: { code: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        colorHex: true,
        divisionId: true,
        division: { select: { code: true, shortName: true } },
        campus: { select: { name: true } },
        _count: { select: { courses: true, programs: true, users: true } },
      },
    }),
    db.program.findMany({
      where: { archivedAt: null, ...scopeFilter, ...courseDeptWhere },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        divisionId: true,
        departmentId: true,
        department: { select: { code: true, name: true } },
      },
    }),
    db.course.findMany({
      where: { archivedAt: null, ...scopeFilter, ...courseDeptWhere },
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        title: true,
        creditHours: true,
        divisionId: true,
        departmentId: true,
        department: { select: { code: true, name: true } },
        _count: { select: { sections: true } },
      },
    }),
    db.section.findMany({
      where: {
        archivedAt: null,
        course: { ...scopeFilter, ...courseDeptWhere },
      },
      orderBy: [{ course: { code: "asc" } }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        courseId: true,
        course: { select: { code: true, title: true, divisionId: true } },
        term: { select: { code: true } },
        _count: { select: { enrollments: true } },
      },
    }),
    db.term.findMany({
      where: { archivedAt: null },
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      select: {
        id: true,
        code: true,
        name: true,
        startDate: true,
        endDate: true,
        isCurrent: true,
      },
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
        { label: "Academic Management" },
      ]}
    >
      <AcademicHub
        actorRole={session.user.role}
        isGlobal={isGlobal}
        initialTab={initialTab}
        initialDeptId={initialDeptId}
        divisions={divisions}
        departments={departments}
        programs={programs}
        courses={courses}
        sections={sections}
        terms={terms.map((t) => ({
          ...t,
          startDate: t.startDate.toISOString(),
          endDate: t.endDate.toISOString(),
        }))}
      />
    </AppShell>
  );
}
