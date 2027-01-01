import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  campusPrismaFilter,
  canAccessAcademicScope,
  divisionPrismaFilter,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const createCourseSchema = z.object({
  departmentId: z.string().uuid("Select a department"),
  programId: z.string().uuid().optional().or(z.literal("")),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  title: z.string().trim().min(2).max(180),
  titleAm: z.string().trim().max(180).optional().or(z.literal("")),
  creditHours: z.coerce.number().int().min(1).max(20).default(3),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const departmentId = searchParams.get("departmentId") ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const campusId = searchParams.get("campusId")?.trim() || null;
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "20")));

  if (auth.session.user.role === "DEPT_HEAD" && !auth.session.user.departmentId) {
    return NextResponse.json({ items: [], total: 0, page, pageSize });
  }

  const enforcedDeptId =
    auth.session.user.role === "DEPT_HEAD"
      ? auth.session.user.departmentId
      : departmentId || undefined;

  const where = {
    archivedAt: null,
    ...divisionPrismaFilter(auth.session.user, divisionId),
    ...campusPrismaFilter(auth.session.user, campusId),
    ...(enforcedDeptId ? { departmentId: enforcedDeptId } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.course.findMany({
      where,
      orderBy: { code: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        title: true,
        titleAm: true,
        creditHours: true,
        divisionId: true,
        campusId: true,
        departmentId: true,
        division: { select: { id: true, code: true, shortName: true } },
        campus: { select: { id: true, code: true, name: true } },
        department: { select: { code: true, name: true, colorHex: true } },
        _count: { select: { sections: true } },
      },
    }),
    db.course.count({ where }),
  ]);

  return NextResponse.json({ items, total, page, pageSize });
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
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const dept = await db.department.findUnique({
    where: { id: parsed.data.departmentId },
    select: { id: true, divisionId: true, campusId: true },
  });
  if (!dept) return apiError(404, "NOT_FOUND", "Department not found.");

  if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: dept.campusId,
      divisionId: dept.divisionId,
      departmentId: dept.id,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only create courses in your authorized campus, academic structure, and department.",
    );
  }

  if (parsed.data.programId) {
    const program = await db.program.findUnique({
      where: { id: parsed.data.programId },
      select: { id: true, departmentId: true, campusId: true, divisionId: true },
    });
    if (!program) return apiError(404, "NOT_FOUND", "Selected program not found.");
    if (program.departmentId !== dept.id) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected program does not belong to the chosen department.",
      );
    }
    if (dept.campusId && program.campusId && program.campusId !== dept.campusId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected program belongs to a different campus than the department.",
      );
    }
  }

  const existing = await db.course.findUnique({ where: { code: parsed.data.code } });
  if (existing) return apiError(409, "CONFLICT", "A course with this code already exists.");

  const item = await db.course.create({
    data: {
      divisionId: dept.divisionId,
      campusId: dept.campusId,
      departmentId: parsed.data.departmentId,
      programId: parsed.data.programId || null,
      code: parsed.data.code,
      title: parsed.data.title,
      titleAm: parsed.data.titleAm || null,
      creditHours: parsed.data.creditHours,
    },
    select: {
      id: true,
      code: true,
      title: true,
      creditHours: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
      division: { select: { id: true, code: true, shortName: true } },
      campus: { select: { id: true, code: true, name: true } },
      department: { select: { code: true, name: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "COURSE_CREATED",
    entityType: "Course",
    entityId: item.id,
    metaJson: {
      code: item.code,
      divisionId: item.divisionId,
      campusId: item.campusId,
      departmentId: item.departmentId,
    },
    request,
  });

  return NextResponse.json({ item }, { status: 201 });
}
