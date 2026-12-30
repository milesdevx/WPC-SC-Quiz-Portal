import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { divisionPrismaFilter, getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const campusId = searchParams.get("campusId")?.trim() || null;
  const departmentId = searchParams.get("departmentId")?.trim() || null;
  const programId = searchParams.get("programId")?.trim() || null;
  const termId = searchParams.get("termId")?.trim() || null;
  const courseId = searchParams.get("courseId")?.trim() || null;
  const sectionId = searchParams.get("sectionId")?.trim() || null;
  const instructorId = searchParams.get("instructorId")?.trim() || null;
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "25")));

  const isDeptHead = auth.session.user.role === "DEPT_HEAD";
  const allowedDepts = isDeptHead ? getDeptHeadDepartmentIds(auth.session.user) : [];
  const scopeFilter = divisionPrismaFilter(auth.session.user, divisionId);

  const courseWhere = {
    archivedAt: null,
    ...scopeFilter,
    ...(campusId ? { campusId } : {}),
    ...(programId ? { programId } : {}),
    ...(courseId ? { id: courseId } : {}),
    ...(isDeptHead
      ? {
          departmentId: {
            in: allowedDepts.length > 0 ? allowedDepts : ["00000000-0000-0000-0000-000000000000"],
          },
        }
      : departmentId
        ? { departmentId }
        : {}),
  };

  const where = {
    ...(instructorId ? { instructorId } : {}),
    ...(sectionId ? { sectionId } : {}),
    section: {
      archivedAt: null,
      ...(termId ? { termId } : {}),
      course: courseWhere,
    },
    ...(q
      ? {
          instructor: {
            OR: [
              { fullName: { contains: q, mode: "insensitive" as const } },
              { employeeId: { contains: q, mode: "insensitive" as const } },
              { username: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } },
            ],
          },
        }
      : {}),
  };

  const instructorWhere = {
    role: "INSTRUCTOR" as const,
    archivedAt: null,
    status: "ACTIVE" as const,
    ...scopeFilter,
    ...(isDeptHead
      ? {
          departmentId: {
            in: allowedDepts.length > 0 ? allowedDepts : ["00000000-0000-0000-0000-000000000000"],
          },
        }
      : departmentId
        ? { departmentId }
        : {}),
  };

  const [items, total, instructors] = await Promise.all([
    db.teachingAssignment.findMany({
      where,
      orderBy: [{ section: { course: { code: "asc" } } }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        isPrimary: true,
        instructorId: true,
        sectionId: true,
        createdAt: true,
        instructor: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            username: true,
            email: true,
            division: { select: { shortName: true, code: true } },
            campus: { select: { name: true } },
            department: { select: { code: true, name: true } },
          },
        },
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            term: { select: { id: true, code: true, name: true } },
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                division: { select: { id: true, shortName: true } },
                campus: { select: { id: true, name: true } },
                department: { select: { id: true, code: true, name: true } },
                program: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
      },
    }),
    db.teachingAssignment.count({ where }),
    db.user.findMany({
      where: instructorWhere,
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        employeeId: true,
        username: true,
        email: true,
        divisionId: true,
        departmentId: true,
        department: { select: { name: true } },
      },
    }),
  ]);

  return NextResponse.json({ items, total, page, pageSize, instructors });
}
