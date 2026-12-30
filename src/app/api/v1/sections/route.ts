import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDepartmentScoped, getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createSectionSchema = z.object({
  courseId: z.string().uuid("Select a course"),
  termId: z.string().uuid("Select a term"),
  code: z.string().trim().min(1).max(32).toUpperCase(),
  name: z.string().trim().min(1).max(120),
  capacity: z.coerce.number().int().min(1).max(500).optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get("courseId") ?? "";

  const deptIds =
    auth.session.user.role === "DEPT_HEAD" ? getDeptHeadDepartmentIds(auth.session.user) : [];

  const where = {
    archivedAt: null,
    ...(courseId ? { courseId } : {}),
    ...(auth.session.user.role === "DEPT_HEAD"
      ? {
          course: {
            departmentId: {
              in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"],
            },
          },
        }
      : {}),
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
      course: {
        select: { id: true, code: true, title: true, department: { select: { name: true } } },
      },
      term: { select: { id: true, code: true, name: true } },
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
    select: { id: true, departmentId: true, divisionId: true },
  });
  if (!course) return apiError(404, "NOT_FOUND", "Course not found.");

  if (!canAccessDepartmentScoped(auth.session.user, course.departmentId, course.divisionId)) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only create sections in your authorized division and department.",
    );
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
          capacity: parsed.data.capacity ?? existing.capacity,
        },
        select: { id: true, code: true, name: true, capacity: true },
      })
    : await db.section.create({
        data: {
          courseId: parsed.data.courseId,
          termId: parsed.data.termId,
          code: parsed.data.code,
          name: parsed.data.name,
          capacity: parsed.data.capacity ?? null,
        },
        select: { id: true, code: true, name: true, capacity: true },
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
