import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: sectionId } = await context.params;
  if (!uuidSchema.safeParse(sectionId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid section ID.");
  }

  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: {
      id: true,
      course: { select: { departmentId: true, divisionId: true, campusId: true } },
    },
  });
  if (!section) return apiError(404, "NOT_FOUND", "Section not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: section.course.campusId,
      divisionId: section.course.divisionId,
      departmentId: section.course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only view eligible students in your authorized campus, academic structure, and department.",
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const departmentId = searchParams.get("departmentId")?.trim() || null;
  const programId = searchParams.get("programId")?.trim() || null;
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "25")));

  const where = {
    role: "STUDENT" as const,
    archivedAt: null,
    status: "ACTIVE" as const,
    ...(section.course.divisionId ? { divisionId: section.course.divisionId } : {}),
    ...(section.course.campusId ? { campusId: section.course.campusId } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(programId ? { programId } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { studentId: { contains: q, mode: "insensitive" as const } },
            { username: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [students, total, enrolledRows] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { fullName: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        fullName: true,
        username: true,
        studentId: true,
        email: true,
        department: { select: { id: true, code: true, name: true } },
        program: { select: { id: true, code: true, name: true } },
      },
    }),
    db.user.count({ where }),
    db.enrollment.findMany({
      where: { sectionId },
      select: { studentId: true },
    }),
  ]);

  const enrolledSet = new Set(enrolledRows.map((e) => e.studentId));

  return NextResponse.json({
    items: students.map((s) => ({
      ...s,
      isEnrolled: enrolledSet.has(s.id),
    })),
    total,
    page,
    pageSize,
  });
}
