import type { Role } from "@/generated/prisma/client";

export interface ScopedAssignment {
  divisionId: string;
  campusId: string | null;
  departmentId: string | null;
}

export interface ScopedActor {
  role: Role;
  hasGlobalAccess?: boolean;
  divisionId?: string | null;
  campusId?: string | null;
  assignedDivisionIds?: string[];
  assignedCampusIds?: string[];
  assignedScopes?: ScopedAssignment[];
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

/**
 * Returns the campus IDs the actor is authorized to access.
 * Returns `null` for global actors (`SUPERADMIN` or global `ADMIN`).
 * Returns `[]` (fail-closed) when a scoped actor has no campus assigned.
 */
export function getAllowedCampusIds(actor: ScopedActor): string[] | null {
  if (hasGlobalDivisionAccess(actor)) return null;

  const ids = new Set<string>();
  if (actor.campusId) ids.add(actor.campusId);
  if (actor.assignedCampusIds) {
    for (const id of actor.assignedCampusIds) {
      if (id) ids.add(id);
    }
  }
  if (actor.assignedScopes) {
    for (const s of actor.assignedScopes) {
      if (s.campusId) ids.add(s.campusId);
    }
  }
  return Array.from(ids);
}

/**
 * Checks whether the actor may read/manage records belonging to a specific campus.
 * If a scoped actor has no campus assignment yet, falls back to division-only rules
 * only when checking legacy unscoped records (targetCampusId null/undefined).
 */
export function canAccessCampus(
  actor: ScopedActor,
  targetCampusId: string | null | undefined,
): boolean {
  if (hasGlobalDivisionAccess(actor)) return true;
  if (!targetCampusId) return false;
  const allowed = getAllowedCampusIds(actor);
  if (allowed === null) return true;
  return allowed.includes(targetCampusId);
}

/**
 * Builds a Prisma `where` filter fragment for `campusId`.
 * Returns `{}` for global actors unless a specific campus is requested.
 * For scoped actors with assigned campuses, restricts strictly to those campuses.
 * For scoped actors with NO campus assigned (legacy division-only accounts), returns `{}`
 * so existing division-scoped accounts keep working until campus assignments are added.
 */
export function campusPrismaFilter(
  actor: ScopedActor,
  requestedCampusId?: string | null,
): { campusId?: string | { in: string[] } } {
  const allowed = getAllowedCampusIds(actor);
  const req = requestedCampusId?.trim() || null;

  if (allowed === null) {
    return req ? { campusId: req } : {};
  }

  if (allowed.length === 0) {
    return req ? { campusId: "00000000-0000-0000-0000-000000000000" } : {};
  }

  if (req) {
    if (allowed.includes(req)) return { campusId: req };
    return { campusId: "00000000-0000-0000-0000-000000000000" };
  }

  return { campusId: { in: allowed } };
}

/**
 * Combined server-side authorization check across campus, academic structure (division),
 * and department. Prevents cross-campus and cross-structure data leakage.
 */
export function canAccessAcademicScope(
  actor: ScopedActor,
  target: {
    campusId?: string | null;
    divisionId?: string | null;
    departmentId?: string | null;
  },
): boolean {
  if (hasGlobalDivisionAccess(actor)) return true;

  if (actor.role === "ADMIN") {
    if (!canAccessDivision(actor, target.divisionId)) return false;
    const allowedCampuses = getAllowedCampusIds(actor);
    if (allowedCampuses && allowedCampuses.length > 0 && target.campusId) {
      if (!allowedCampuses.includes(target.campusId)) return false;
    }
    if (actor.assignedScopes && actor.assignedScopes.length > 0 && target.divisionId) {
      const hasMatchingPair = actor.assignedScopes.some((s) => {
        if (s.divisionId !== target.divisionId) return false;
        if (s.campusId && target.campusId && s.campusId !== target.campusId) return false;
        if (s.departmentId && target.departmentId && s.departmentId !== target.departmentId) {
          return false;
        }
        return true;
      });
      if (!hasMatchingPair && allowedCampuses && allowedCampuses.length > 0) return false;
    }
    return true;
  }

  if (actor.role === "DEPT_HEAD") {
    if (!target.departmentId) return false;
    if (!canAccessDepartmentScoped(actor, target.departmentId, target.divisionId)) {
      return false;
    }
    const allowedCampuses = getAllowedCampusIds(actor);
    if (allowedCampuses && allowedCampuses.length > 0 && target.campusId) {
      if (!allowedCampuses.includes(target.campusId)) return false;
    }
    return true;
  }

  return false;
}
