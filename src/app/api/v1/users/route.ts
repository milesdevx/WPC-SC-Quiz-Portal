import { NextResponse } from "next/server";
import { z } from "zod";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import {
  campusPrismaFilter,
  canAccessDivision,
  canManageAccountRole,
  divisionPrismaFilter,
  getDeptHeadDepartmentIds,
} from "@/lib/auth/permissions";
import { generateTemporaryPassword } from "@/lib/csv-import";
import { db } from "@/lib/db";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(180),
  username: z.string().trim().max(64).optional().or(z.literal("")),
  role: z.enum(["ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"]),
  gender: z.enum(["MALE", "FEMALE"]).nullable().optional(),
  studentId: z.string().trim().max(64).optional().or(z.literal("")),
  employeeId: z.string().trim().max(64).optional().or(z.literal("")),
  email: z.string().trim().email().toLowerCase().optional().or(z.literal("")),
  divisionId: z.string().uuid().optional().or(z.literal("")),
  campusId: z.string().uuid().optional().or(z.literal("")),
  departmentId: z.string().uuid().optional().or(z.literal("")),
  programId: z.string().uuid().optional().or(z.literal("")),
  hasGlobalAccess: z.boolean().optional(),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128)
    .optional()
    .or(z.literal("")),
  mustChangePassword: z.boolean().optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;
  const isDeptHead = auth.session.user.role === "DEPT_HEAD";
  const deptHeadDeptIds = isDeptHead ? getDeptHeadDepartmentIds(auth.session.user) : [];

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const roleParam = searchParams.get("role") ?? "";
  const statusParam = searchParams.get("status") ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const campusId = searchParams.get("campusId")?.trim() || null;
  const departmentId = searchParams.get("departmentId")?.trim() || null;
  const programId = searchParams.get("programId")?.trim() || null;
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "20")));

  const validRoles = ["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"];
  const validStatuses = ["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"];

  const where = {
    archivedAt: null,
    ...(isDeptHead
      ? {
          departmentId: {
            in:
              departmentId && deptHeadDeptIds.includes(departmentId)
                ? [departmentId]
                : deptHeadDeptIds,
          },
          ...campusPrismaFilter(auth.session.user, campusId),
          role: { in: ["INSTRUCTOR", "STUDENT"] as Role[] },
        }
      : {
          ...divisionPrismaFilter(auth.session.user, divisionId),
          ...campusPrismaFilter(auth.session.user, campusId),
          ...(departmentId ? { departmentId } : {}),
          ...(validRoles.includes(roleParam) ? { role: roleParam as Role } : {}),
        }),
    ...(programId ? { programId } : {}),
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

  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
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
        mustChangePassword: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        division: { select: { id: true, code: true, shortName: true } },
        campus: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
        program: { select: { id: true, code: true, name: true } },
        createdAt: true,
      },
    }),
    db.user.count({ where }),
  ]);

  return NextResponse.json({ items, total, page, pageSize });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;
  const isDeptHead = auth.session.user.role === "DEPT_HEAD";
  const deptHeadDeptIds = isDeptHead ? getDeptHeadDepartmentIds(auth.session.user) : [];

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  if (!canManageAccountRole(auth.session.user.role, parsed.data.role)) {
    return apiError(
      403,
      "FORBIDDEN",
      isDeptHead
        ? "Department Heads can only create STUDENT or INSTRUCTOR accounts."
        : "Only a SUPERADMIN can create ADMIN accounts.",
    );
  }
  if (isDeptHead) {
    if (!parsed.data.departmentId || !deptHeadDeptIds.includes(parsed.data.departmentId)) {
      return apiError(
        403,
        "FORBIDDEN",
        "You can only create students and instructors within your own department.",
      );
    }
  }

  const hasGlobalAccess =
    auth.session.user.role === "SUPERADMIN" && parsed.data.role === "ADMIN"
      ? Boolean(parsed.data.hasGlobalAccess)
      : false;

  // Derive division from selected department if not explicitly supplied
  let targetDivisionId = parsed.data.divisionId || auth.session.user.divisionId || null;
  let targetCampusId = parsed.data.campusId || null;

  if (parsed.data.departmentId) {
    const dept = await db.department.findUnique({
      where: { id: parsed.data.departmentId },
      select: { id: true, divisionId: true, campusId: true },
    });
    if (!dept) return apiError(404, "NOT_FOUND", "Selected department not found.");
    if (targetDivisionId && dept.divisionId && dept.divisionId !== targetDivisionId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected department does not belong to the chosen academic division.",
      );
    }
    targetDivisionId = targetDivisionId ?? dept.divisionId;
    targetCampusId = targetCampusId ?? dept.campusId;
  }

  if (
    !hasGlobalAccess &&
    targetDivisionId &&
    !canAccessDivision(auth.session.user, targetDivisionId)
  ) {
    return apiError(403, "FORBIDDEN", "You cannot create users outside your assigned program.");
  }

  if (!targetCampusId && targetDivisionId) {
    const campus = await db.campus.findFirst({
      where: { divisionId: targetDivisionId, archivedAt: null },
      select: { id: true },
    });
    targetCampusId = campus?.id ?? null;
  }

  const email = parsed.data.email || null;
  const studentId = parsed.data.studentId || null;
  const employeeId = parsed.data.employeeId || null;
  const username = parsed.data.username || null;

  if (!username && !email && !studentId && !employeeId) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Provide at least a username, student ID, employee ID, or email address.",
    );
  }

  const customPassword = parsed.data.password?.trim() || "";
  if (customPassword && auth.session.user.role !== "SUPERADMIN" && parsed.data.role === "ADMIN") {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can assign custom passwords for admins.");
  }
  const hasCustomPassword = customPassword.length > 0;
  const generatedPassword = hasCustomPassword ? null : generateTemporaryPassword();
  const passwordHash = await hashPassword(customPassword || generatedPassword || "");
  const mustChangePassword = parsed.data.mustChangePassword ?? !hasCustomPassword;

  try {
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: parsed.data.fullName,
          username,
          role: parsed.data.role,
          gender: parsed.data.gender ?? null,
          email,
          studentId,
          employeeId,
          divisionId: targetDivisionId,
          campusId: targetCampusId,
          departmentId: parsed.data.departmentId || null,
          programId: parsed.data.programId || null,
          hasGlobalAccess,
          passwordHash,
          status: "ACTIVE",
          mustChangePassword,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          gender: true,
          email: true,
          studentId: true,
          employeeId: true,
          status: true,
          hasGlobalAccess: true,
          mustChangePassword: true,
          divisionId: true,
          campusId: true,
          departmentId: true,
          programId: true,
          division: { select: { id: true, code: true, shortName: true } },
          campus: { select: { id: true, code: true, name: true } },
          department: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
        },
      });

      if (targetDivisionId) {
        await tx.userDivisionAssignment.upsert({
          where: {
            userId_divisionId: { userId: created.id, divisionId: targetDivisionId },
          },
          update: {
            campusId: targetCampusId,
            departmentId: parsed.data.departmentId || null,
          },
          create: {
            userId: created.id,
            divisionId: targetDivisionId,
            campusId: targetCampusId,
            departmentId: parsed.data.departmentId || null,
            isPrimary: true,
          },
        });
      }

      return created;
    });

    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user.id,
      metaJson: {
        role: user.role,
        gender: user.gender,
        studentId: user.studentId,
        email: user.email,
        divisionId: user.divisionId,
        campusId: user.campusId,
        hasGlobalAccess: user.hasGlobalAccess,
      },
      request,
    });

    return NextResponse.json(
      {
        item: user,
        temporaryPassword: generatedPassword,
        customPasswordAssigned: hasCustomPassword,
      },
      { status: 201 },
    );
  } catch {
    return apiError(
      409,
      "CONFLICT",
      "A user with this username, student ID, employee ID, or email already exists.",
    );
  }
}
