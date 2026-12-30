import type { Role } from "@/generated/prisma/client";

export interface ScopedActor {
  role: Role;
  hasGlobalAccess?: boolean;
  divisionId?: string | null;
  assignedDivisionIds?: string[];
  departmentId: string | null;
  headedDepartmentIds?: string[];
}

/**
 * Only SUPERADMIN may manage (issue reset codes, unlock, edit, archive)
 * ADMIN or SUPERADMIN accounts.
 */
export function canManageAccountRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === "SUPERADMIN") return true;
  if (actorRole === "ADMIN") {
    return targetRole !== "SUPERADMIN" && targetRole !== "ADMIN";
  }
  if (actorRole === "DEPT_HEAD") {
    return targetRole === "STUDENT" || targetRole === "INSTRUCTOR";
  }
  return false;
}

/**
 * Returns true if the user is allowed to access records across ALL divisions
 * (both Diploma and Degree). Only SUPERADMIN or an ADMIN explicitly granted
 * `hasGlobalAccess` has global cross-division visibility.
 */
export function hasGlobalDivisionAccess(actor: ScopedActor): boolean {
  if (actor.role === "SUPERADMIN") return true;
  if (actor.role === "ADMIN" && actor.hasGlobalAccess === true) return true;
  return false;
}

/**
 * Returns the list of division IDs the actor is authorized to access.
 * Returns `null` when the actor has unrestricted global access.
 * Returns `[]` (fail-closed) if a scoped user has no division assigned.
 */
export function getAllowedDivisionIds(actor: ScopedActor): string[] | null {
  if (hasGlobalDivisionAccess(actor)) return null;

  const ids = new Set<string>();
  if (actor.divisionId) ids.add(actor.divisionId);
  if (actor.assignedDivisionIds) {
    for (const id of actor.assignedDivisionIds) {
      if (id) ids.add(id);
    }
  }
  return Array.from(ids);
}

/**
 * Checks whether the actor may read/manage records belonging to a specific division.
 */
export function canAccessDivision(
  actor: ScopedActor,
  targetDivisionId: string | null | undefined,
): boolean {
  if (hasGlobalDivisionAccess(actor)) return true;
  if (!targetDivisionId) return false;
  const allowed = getAllowedDivisionIds(actor);
  return Boolean(allowed?.includes(targetDivisionId));
}

/**
 * Server-side department scope check:
 * SUPERADMIN / global ADMIN see all departments.
 * Scoped ADMIN sees departments in their assigned division(s).
 * DEPT_HEAD sees only their own department (within their division if set).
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

export function getDeptHeadDepartmentIds(actor: ScopedActor): string[] {
  const ids = new Set<string>();
  if (actor.departmentId) ids.add(actor.departmentId);
  if (actor.headedDepartmentIds) {
    for (const id of actor.headedDepartmentIds) {
      if (id) ids.add(id);
    }
  }
  return Array.from(ids);
}

export function canAccessDepartmentScoped(
  actor: ScopedActor,
  targetDepartmentId: string,
  targetDivisionId?: string | null,
): boolean {
  if (hasGlobalDivisionAccess(actor)) return true;

  if (actor.role === "ADMIN") {
    return canAccessDivision(actor, targetDivisionId);
  }

  if (actor.role === "DEPT_HEAD") {
    const allowedDepts = getDeptHeadDepartmentIds(actor);
    if (!allowedDepts.includes(targetDepartmentId)) return false;
    if (
      targetDivisionId &&
      actor.divisionId &&
      targetDivisionId !== actor.divisionId &&
      !actor.assignedDivisionIds?.includes(targetDivisionId)
    ) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Builds a Prisma `where` filter fragment for `divisionId`.
 * Returns `{}` for global actors so all divisions are included.
 * For scoped actors with no division assigned, returns an impossible filter (fail-closed).
 */
export function divisionPrismaFilter(
  actor: ScopedActor,
  requestedDivisionId?: string | null,
): { divisionId?: string | { in: string[] } } {
  const allowed = getAllowedDivisionIds(actor);
  const req = requestedDivisionId?.trim() || null;

  if (allowed === null) {
    return req ? { divisionId: req } : {};
  }

  if (allowed.length === 0) {
    return { divisionId: "00000000-0000-0000-0000-000000000000" };
  }

  if (req) {
    if (allowed.includes(req)) return { divisionId: req };
    return { divisionId: "00000000-0000-0000-0000-000000000000" };
  }

  return { divisionId: { in: allowed } };
}
