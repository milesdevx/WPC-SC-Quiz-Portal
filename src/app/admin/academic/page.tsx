import { AcademicHub, type AcademicTab } from "@/components/admin/academic-hub";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import {
  campusPrismaFilter,
  divisionPrismaFilter,
  getAllowedCampusIds,
  getAllowedDivisionIds,
  getDeptHeadDepartmentIds,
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

  const allowedDivIds = getAllowedDivisionIds(session.user);
  const allowedCampusIds = getAllowedCampusIds(session.user);
  const scopeFilter = divisionPrismaFilter(session.user);
  const campusFilter = campusPrismaFilter(session.user);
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

  const [campuses, divisions, departments, programs, levels, courses, sections, terms] =
    await Promise.all([
      db.campus.findMany({
        where: {
          archivedAt: null,
          isActive: true,
          ...(allowedCampusIds === null || allowedCampusIds.length === 0
            ? {}
            : { id: { in: allowedCampusIds } }),
        },
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          location: true,
          divisionId: true,
          structureOfferings: {
            select: { divisionId: true, isEnabled: true },
          },
        },
      }),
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
        where: { archivedAt: null, ...scopeFilter, ...campusFilter, ...deptWhere },
        orderBy: [{ division: { code: "asc" } }, { name: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          colorHex: true,
          divisionId: true,
          campusId: true,
          division: { select: { code: true, shortName: true } },
          campus: { select: { id: true, code: true, name: true } },
          _count: { select: { courses: true, programs: true, users: true } },
        },
      }),
      db.program.findMany({
        where: { archivedAt: null, ...scopeFilter, ...campusFilter, ...courseDeptWhere },
        orderBy: { name: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          divisionId: true,
          campusId: true,
          departmentId: true,
          department: { select: { code: true, name: true } },
          campus: { select: { id: true, code: true, name: true } },
          division: { select: { code: true, shortName: true } },
          levels: {
            where: { archivedAt: null },
            orderBy: { rank: "asc" },
            select: { id: true, name: true, rank: true, kind: true },
          },
        },
      }),
      db.level.findMany({
        where: {
          archivedAt: null,
          program: { archivedAt: null, ...scopeFilter, ...campusFilter, ...courseDeptWhere },
        },
        orderBy: [{ programId: "asc" }, { rank: "asc" }],
        select: { id: true, programId: true, name: true, rank: true, kind: true },
      }),
      db.course.findMany({
        where: { archivedAt: null, ...scopeFilter, ...campusFilter, ...courseDeptWhere },
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          title: true,
          creditHours: true,
          divisionId: true,
          campusId: true,
          departmentId: true,
          programId: true,
          campus: { select: { id: true, code: true, name: true } },
          division: { select: { code: true, shortName: true } },
          department: { select: { code: true, name: true } },
          _count: { select: { sections: true } },
        },
      }),
      db.section.findMany({
        where: {
          archivedAt: null,
          course: { ...scopeFilter, ...campusFilter, ...courseDeptWhere },
        },
        orderBy: [{ course: { code: "asc" } }, { code: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          courseId: true,
          levelId: true,
          level: { select: { id: true, name: true, rank: true, kind: true } },
          course: {
            select: {
              code: true,
              title: true,
              divisionId: true,
              campusId: true,
              campus: { select: { code: true, name: true } },
              division: { select: { code: true, shortName: true } },
            },
          },
          term: {
            select: {
              code: true,
              name: true,
              academicYear: true,
              semesterNumber: true,
            },
          },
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
          campusId: true,
          divisionId: true,
          academicYear: true,
          semesterNumber: true,
          startDate: true,
          endDate: true,
          isCurrent: true,
          campus: { select: { code: true, name: true } },
          division: { select: { code: true, shortName: true } },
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
        initialTab={initialTab}
        initialDeptId={initialDeptId}
        campuses={campuses}
        divisions={divisions}
        departments={departments}
        programs={programs}
        levels={levels}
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
