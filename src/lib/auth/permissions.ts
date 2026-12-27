import type { Role } from "@/generated/prisma/client";

/**
 * Only SUPERADMIN may manage (issue reset codes, unlock, edit, archive)
 * ADMIN or SUPERADMIN accounts.
 */
export function canManageAccountRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === "SUPERADMIN") return true;
  if (actorRole === "ADMIN") {
    return targetRole !== "SUPERADMIN" && targetRole !== "ADMIN";
  }
  return false;
}

/**
 * Server-side department scope check:
 * SUPERADMIN/ADMIN see all departments; DEPT_HEAD sees only their own department.
 */
export function canAccessDepartment(
  actorRole: Role,
  actorDepartmentId: string | null,
  targetDepartmentId: string,
): boolean {
  if (actorRole === "SUPERADMIN" || actorRole === "ADMIN") return true;
  if (actorRole === "DEPT_HEAD") {
    return actorDepartmentId !== null && actorDepartmentId === targetDepartmentId;
  }
  return false;
}
