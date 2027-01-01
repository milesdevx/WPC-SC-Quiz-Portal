import { NextResponse } from "next/server";
import { z } from "zod";
import type { Role } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import {
  canAccessDivision,
  canManageAccountRole,
  getDeptHeadDepartmentIds,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(180).optional(),
  username: z.string().trim().max(64).nullable().optional(),
  gender: z.enum(["MALE", "FEMALE"]).nullable().optional(),
  email: z.string().trim().email().toLowerCase().nullable().optional(),
  studentId: z.string().trim().max(64).nullable().optional(),
  employeeId: z.string().trim().max(64).nullable().optional(),
  role: z.enum(["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "PENDING_APPROVAL"]).optional(),
  divisionId: z.string().uuid().nullable().optional(),
  campusId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  headedDepartmentIds: z.array(z.string().uuid()).optional(),
  programId: z.string().uuid().nullable().optional(),
  levelId: z.string().uuid().nullable().optional(),
  hasGlobalAccess: z.boolean().optional(),
  newPassword: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128)
    .optional()
    .or(z.literal("")),
  mustChangePassword: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

function parseUniqueConflictField(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("User_email_key") || msg.includes("(`email`)")) return "email";
  if (msg.includes("User_username_key") || msg.includes("(`username`)")) return "username";
  if (msg.includes("User_studentId_key") || msg.includes("(`studentId`)")) return "student ID";
  if (msg.includes("User_employeeId_key") || msg.includes("(`employeeId`)")) return "employee ID";
  return "username, email, student ID, or employee ID";
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      role: true,
      username: true,
      studentId: true,
      employeeId: true,
      email: true,
      fullName: true,
      fullNameAm: true,
      gender: true,
      phone: true,
      status: true,
      hasGlobalAccess: true,
      mustChangePassword: true,
      failedLoginCount: true,
      lockedUntil: true,
      lastLoginAt: true,
      preferredLocale: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
      programId: true,
      levelId: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
      division: { select: { id: true, code: true, shortName: true, name: true } },
      campus: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      level: { select: { id: true, name: true } },
      _count: {
        select: {
          enrollments: true,
          teachingAssignments: true,
          attempts: true,
          results: true,
        },
      },
    },
  });

  if (!user) return apiError(404, "NOT_FOUND", "User not found.");
  if (!canManageAccountRole(auth.session.user.role, user.role)) {
    return apiError(403, "FORBIDDEN", "Not allowed to access this user account.");
  }
  if (
    auth.session.user.role === "DEPT_HEAD" &&
    (!user.departmentId || !getDeptHeadDepartmentIds(auth.session.user).includes(user.departmentId))
  ) {
    return apiError(403, "FORBIDDEN", "You cannot access users outside your department.");
  }
  if (user.divisionId && !canAccessDivision(auth.session.user, user.divisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot access users outside your assigned program.");
  }

  const activeSessions = await db.session.count({
    where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
  });

  return NextResponse.json({ item: { ...user, activeSessions } });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      role: true,
      gender: true,
      status: true,
      divisionId: true,
      campusId: true,
      departmentId: true,
      hasGlobalAccess: true,
    },
  });
  if (!target) return apiError(404, "NOT_FOUND", "User not found.");

  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Not allowed to edit this account role.");
  }
  if (
    auth.session.user.role === "DEPT_HEAD" &&
    (!target.departmentId ||
      !getDeptHeadDepartmentIds(auth.session.user).includes(target.departmentId))
  ) {
    return apiError(403, "FORBIDDEN", "You cannot edit users outside your department.");
  }
  if (target.divisionId && !canAccessDivision(auth.session.user, target.divisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot edit users outside your assigned program.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  // Prevent users from changing their own role or privilege flags
  if (id === auth.session.user.id) {
    if (parsed.data.role !== undefined && parsed.data.role !== target.role) {
      return apiError(403, "FORBIDDEN", "You cannot change your own role.");
    }
    if (
      parsed.data.status !== undefined &&
      parsed.data.status !== "ACTIVE" &&
      target.status === "ACTIVE"
    ) {
      return apiError(400, "BAD_REQUEST", "You cannot deactivate your own account.");
    }
    if (
      parsed.data.hasGlobalAccess !== undefined &&
      parsed.data.hasGlobalAccess !== target.hasGlobalAccess
    ) {
      return apiError(403, "FORBIDDEN", "You cannot change your own privilege level.");
    }
  }

  const nextRole: Role = parsed.data.role ?? target.role;

  // Only SUPERADMIN may assign ADMIN or SUPERADMIN roles
  if (
    parsed.data.role !== undefined &&
    !canManageAccountRole(auth.session.user.role, parsed.data.role)
  ) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can assign ADMIN or SUPERADMIN roles.");
  }

  // Prevent deactivating or demoting the last active SUPERADMIN
  const demotingSuperadmin = target.role === "SUPERADMIN" && nextRole !== "SUPERADMIN";
  const suspendingSuperadmin =
    target.role === "SUPERADMIN" &&
    parsed.data.status !== undefined &&
    parsed.data.status !== "ACTIVE";
  if (demotingSuperadmin || suspendingSuperadmin) {
    const activeSupers = await db.user.count({
      where: { role: "SUPERADMIN", status: "ACTIVE", archivedAt: null },
    });
    if (activeSupers <= 1) {
      return apiError(
        409,
        "CONFLICT",
        "Cannot deactivate or demote the last active SUPERADMIN account.",
      );
    }
  }

  const nextDivisionId =
    parsed.data.divisionId !== undefined ? parsed.data.divisionId : target.divisionId;
  let nextCampusId = parsed.data.campusId !== undefined ? parsed.data.campusId : target.campusId;
  const nextHeadedDeptIds =
    parsed.data.headedDepartmentIds !== undefined
      ? Array.from(new Set(parsed.data.headedDepartmentIds))
      : undefined;
  const nextDepartmentId =
    nextHeadedDeptIds && nextHeadedDeptIds.length > 0
      ? (nextHeadedDeptIds[0] ?? null)
      : parsed.data.departmentId !== undefined
        ? parsed.data.departmentId
        : target.departmentId;

  // DEPT_HEAD must always have both division and at least one department assigned
  if (
    nextRole === "DEPT_HEAD" &&
    (!nextDivisionId ||
      (!nextDepartmentId && (!nextHeadedDeptIds || nextHeadedDeptIds.length === 0)))
  ) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Department Heads must have both an academic division and at least one department assigned.",
    );
  }

  if (nextDivisionId && !canAccessDivision(auth.session.user, nextDivisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot assign users to a division outside your scope.");
  }

  if (nextDepartmentId) {
    const dept = await db.department.findUnique({
      where: { id: nextDepartmentId },
      select: { id: true, divisionId: true, campusId: true },
    });
    if (!dept) return apiError(404, "NOT_FOUND", "Selected department not found.");
    if (nextDivisionId && dept.divisionId && dept.divisionId !== nextDivisionId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected department does not belong to the chosen academic division.",
      );
    }
    if (!nextCampusId && dept.campusId) nextCampusId = dept.campusId;
  }

  const nextHasGlobalAccess =
    auth.session.user.role === "SUPERADMIN" && nextRole === "ADMIN"
      ? (parsed.data.hasGlobalAccess ?? target.hasGlobalAccess)
      : nextRole === "SUPERADMIN";

  const customNewPassword = parsed.data.newPassword?.trim() || "";
  if (customNewPassword && auth.session.user.role !== "SUPERADMIN") {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can assign a custom password.");
  }
  const newPasswordHash = customNewPassword ? await hashPassword(customNewPassword) : null;

  const normalizeOpt = (v: string | null | undefined) =>
    v === undefined ? undefined : v === null || v.trim() === "" ? null : v.trim();

  try {
    const updated = await db.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: {
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
          ...(parsed.data.gender !== undefined ? { gender: parsed.data.gender } : {}),
          ...(parsed.data.username !== undefined
            ? { username: normalizeOpt(parsed.data.username) }
            : {}),
          ...(parsed.data.email !== undefined ? { email: normalizeOpt(parsed.data.email) } : {}),
          ...(parsed.data.studentId !== undefined
            ? { studentId: normalizeOpt(parsed.data.studentId) }
            : {}),
          ...(parsed.data.employeeId !== undefined
            ? { employeeId: normalizeOpt(parsed.data.employeeId) }
            : {}),
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.divisionId !== undefined ? { divisionId: nextDivisionId } : {}),
          ...(parsed.data.campusId !== undefined || (!target.campusId && nextCampusId)
            ? { campusId: nextCampusId }
            : {}),
          ...(parsed.data.departmentId !== undefined ? { departmentId: nextDepartmentId } : {}),
          ...(parsed.data.programId !== undefined ? { programId: parsed.data.programId } : {}),
          ...(parsed.data.levelId !== undefined ? { levelId: parsed.data.levelId } : {}),
          ...(newPasswordHash
            ? {
                passwordHash: newPasswordHash,
                mustChangePassword: parsed.data.mustChangePassword ?? false,
                failedLoginCount: 0,
                lockedUntil: null,
              }
            : parsed.data.mustChangePassword !== undefined
              ? { mustChangePassword: parsed.data.mustChangePassword }
              : {}),
          hasGlobalAccess: nextHasGlobalAccess,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          email: true,
          studentId: true,
          employeeId: true,
          gender: true,
          status: true,
          role: true,
          hasGlobalAccess: true,
          divisionId: true,
          campusId: true,
          departmentId: true,
          programId: true,
          levelId: true,
          division: { select: { id: true, code: true, shortName: true } },
          campus: { select: { id: true, code: true, name: true } },
          department: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
        },
      });

      if (nextDivisionId) {
        await tx.userDivisionAssignment.upsert({
          where: { userId_divisionId: { userId: id, divisionId: nextDivisionId } },
          update: {
            campusId: nextCampusId,
            departmentId: nextDepartmentId,
            isPrimary: true,
          },
          create: {
            userId: id,
            divisionId: nextDivisionId,
            campusId: nextCampusId,
            departmentId: nextDepartmentId,
            isPrimary: true,
          },
        });
      }

      if (nextHeadedDeptIds !== undefined && nextRole === "DEPT_HEAD") {
        await tx.department.updateMany({
          where: { headId: id, id: { notIn: nextHeadedDeptIds } },
          data: { headId: null },
        });
        if (nextHeadedDeptIds.length > 0) {
          await tx.department.updateMany({
            where: { id: { in: nextHeadedDeptIds } },
            data: { headId: id },
          });
        }
      }

      const roleChanged = parsed.data.role !== undefined && parsed.data.role !== target.role;
      const statusDeactivated = parsed.data.status !== undefined && parsed.data.status !== "ACTIVE";
      const privilegeChanged = nextHasGlobalAccess !== target.hasGlobalAccess;
      const scopeChanged =
        (parsed.data.divisionId !== undefined && parsed.data.divisionId !== target.divisionId) ||
        (parsed.data.campusId !== undefined && parsed.data.campusId !== target.campusId);

      if (statusDeactivated || newPasswordHash || roleChanged || privilegeChanged || scopeChanged) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return saved;
    });

    await writeAuditLog({
      actorId: auth.session.user.id,
      action: newPasswordHash ? "USER_PASSWORD_ASSIGNED" : "USER_UPDATED",
      entityType: "User",
      entityId: id,
      metaJson: {
        role: updated.role,
        gender: updated.gender,
        ...(parsed.data.gender !== undefined && parsed.data.gender !== target.gender
          ? { previousGender: target.gender }
          : {}),
        status: updated.status,
        divisionId: updated.divisionId,
        campusId: updated.campusId,
        departmentId: updated.departmentId,
        programId: updated.programId,
        hasGlobalAccess: updated.hasGlobalAccess,
        ...(newPasswordHash ? { passwordAssigned: true } : {}),
        ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      },
      request,
    });

    return NextResponse.json({ item: updated });
  } catch (error) {
    const field = parseUniqueConflictField(error);
    return apiError(409, "CONFLICT", `A user with this ${field} already exists.`);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  if (id === auth.session.user.id) {
    return apiError(400, "BAD_REQUEST", "You cannot archive your own account.");
  }

  const target = await db.user.findUnique({
    where: { id },
    select: { id: true, role: true, divisionId: true, departmentId: true },
  });
  if (!target) return apiError(404, "NOT_FOUND", "User not found.");

  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Not allowed to archive this account role.");
  }
  if (
    auth.session.user.role === "DEPT_HEAD" &&
    (!target.departmentId ||
      !getDeptHeadDepartmentIds(auth.session.user).includes(target.departmentId))
  ) {
    return apiError(403, "FORBIDDEN", "You cannot archive users outside your department.");
  }

  if (target.divisionId && !canAccessDivision(auth.session.user, target.divisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot archive users outside your assigned program.");
  }

  if (target.role === "SUPERADMIN") {
    const activeSupers = await db.user.count({
      where: { role: "SUPERADMIN", status: "ACTIVE", archivedAt: null },
    });
    if (activeSupers <= 1) {
      return apiError(409, "CONFLICT", "Cannot archive the last active SUPERADMIN account.");
    }
  }

  let reason: string | null = null;
  try {
    const body = (await request.json()) as { reason?: string };
    reason = body.reason?.trim() || null;
  } catch {
    // optional body
  }

  await db.$transaction([
    db.user.update({
      where: { id },
      data: { archivedAt: new Date(), status: "ARCHIVED" },
    }),
    db.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USER_ARCHIVED",
    entityType: "User",
    entityId: id,
    metaJson: { divisionId: target.divisionId, ...(reason ? { reason } : {}) },
    request,
  });

  return NextResponse.json({ ok: true });
}
