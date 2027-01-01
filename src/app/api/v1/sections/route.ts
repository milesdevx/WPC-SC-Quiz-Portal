import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  campusPrismaFilter,
  canAccessAcademicScope,
  divisionPrismaFilter,
  getDeptHeadDepartmentIds,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createSectionSchema = z.object({
  courseId: z.string().uuid("Select a course"),
  termId: z.string().uuid("Select a term"),
  levelId: z.string().uuid().optional().or(z.literal("")),
  code: z.string().trim().min(1).max(32).toUpperCase(),
  name: z.string().trim().min(1).max(120),
  capacity: z.coerce.number().int().min(1).max(500).optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get("courseId") ?? "";
  const campusId = searchParams.get("campusId")?.trim() || null;
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const termId = searchParams.get("termId")?.trim() || null;
  const levelId = searchParams.get("levelId")?.trim() || null;

  const deptIds =
    auth.session.user.role === "DEPT_HEAD" ? getDeptHeadDepartmentIds(auth.session.user) : [];

  const where = {
    archivedAt: null,
    ...(courseId ? { courseId } : {}),
    ...(termId ? { termId } : {}),
    ...(levelId ? { levelId } : {}),
    course: {
      ...divisionPrismaFilter(auth.session.user, divisionId),
      ...campusPrismaFilter(auth.session.user, campusId),
      ...(auth.session.user.role === "DEPT_HEAD"
        ? {
            departmentId: {
              in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"],
            },
          }
        : {}),
    },
  };

  const items = await db.section.findMany({
    where,
    orderBy: [{ course: { code: "asc" } }, { code: "asc" }],
    take: 100,
    select: {
      id: true,
      code: true,
      name: true,
      capacity: true,
      levelId: true,
      level: { select: { id: true, name: true, rank: true, kind: true } },
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          campusId: true,
          divisionId: true,
          campus: { select: { id: true, code: true, name: true } },
          division: { select: { id: true, code: true, shortName: true } },
          department: { select: { name: true } },
          program: { select: { id: true, code: true, name: true } },
        },
      },
      term: {
        select: { id: true, code: true, name: true, academicYear: true, semesterNumber: true },
      },
      _count: { select: { enrollments: true, teachingAssignments: true } },
    },
  });

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = createSectionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const course = await db.course.findUnique({
    where: { id: parsed.data.courseId },
    select: { id: true, departmentId: true, divisionId: true, campusId: true, programId: true },
  });
  if (!course) return apiError(404, "NOT_FOUND", "Course not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: course.campusId,
      divisionId: course.divisionId,
      departmentId: course.departmentId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only create sections in your authorized campus, academic structure, and department.",
    );
  }

  const term = await db.term.findUnique({
    where: { id: parsed.data.termId },
    select: { id: true, campusId: true, divisionId: true },
  });
  if (!term) return apiError(404, "NOT_FOUND", "Term not found.");
  if (term.campusId && course.campusId && term.campusId !== course.campusId) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected term belongs to a different campus than the course.",
    );
  }
  if (term.divisionId && course.divisionId && term.divisionId !== course.divisionId) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected term belongs to a different academic structure than the course.",
    );
  }

  const resolvedLevelId: string | null = parsed.data.levelId || null;
  if (resolvedLevelId) {
    const level = await db.level.findUnique({
      where: { id: resolvedLevelId },
      select: { id: true, programId: true },
    });
    if (!level) return apiError(404, "NOT_FOUND", "Selected Academic Year / TVET Level not found.");
    if (course.programId && level.programId !== course.programId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected Academic Year / TVET Level does not belong to this course's program.",
      );
    }
  }

  const existing = await db.section.findUnique({
    where: {
      courseId_termId_code: {
        courseId: parsed.data.courseId,
        termId: parsed.data.termId,
        code: parsed.data.code,
      },
    },
  });
  if (existing && !existing.archivedAt) {
    return apiError(
      409,
      "CONFLICT",
      "A section with this code already exists for the course/term.",
    );
  }

  const item = existing
    ? await db.section.update({
        where: { id: existing.id },
        data: {
          archivedAt: null,
          name: parsed.data.name,
          levelId: resolvedLevelId ?? existing.levelId,
          capacity: parsed.data.capacity ?? existing.capacity,
        },
        select: { id: true, code: true, name: true, capacity: true, levelId: true },
      })
    : await db.section.create({
        data: {
          courseId: parsed.data.courseId,
          termId: parsed.data.termId,
          levelId: resolvedLevelId,
          code: parsed.data.code,
          name: parsed.data.name,
          capacity: parsed.data.capacity ?? null,
        },
        select: { id: true, code: true, name: true, capacity: true, levelId: true },
      });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: existing ? "SECTION_RESTORED" : "SECTION_CREATED",
    entityType: "Section",
    entityId: item.id,
    metaJson: { courseId: parsed.data.courseId, code: item.code },
    request,
  });

  return NextResponse.json({ item }, { status: existing ? 200 : 201 });
}
