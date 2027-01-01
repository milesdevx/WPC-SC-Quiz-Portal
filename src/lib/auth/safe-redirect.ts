import type { Role } from "@/generated/prisma/client";

const BLOCKED_NEXT_PREFIXES = ["/login", "/register", "/logout", "/forbidden", "/api"];

/**
 * Validates that a post-login redirect target is a safe, relative same-origin path.
 * Blocks protocol-relative URLs, external origins, backslashes, control characters,
 * and auth/API routes.
 */
export function isSafeRelativePath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (trimmed.includes("\\") || /[\r\n\t\0]/.test(trimmed)) return null;

  const pathname = trimmed.split("?")[0]?.split("#")[0] ?? "";
  for (const prefix of BLOCKED_NEXT_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return null;
    }
  }
  return trimmed;
}

/**
 * Ensures a safe relative path is also permitted for the authenticated user's role.
 * Fails closed to `null` when the path is unsafe or outside the user's permissions.
 */
export function resolveSafeNextPath(raw: string | null | undefined, role: Role): string | null {
  const safePath = isSafeRelativePath(raw);
  if (!safePath) return null;

  const pathname = safePath.split("?")[0]?.split("#")[0] ?? "";

  if (pathname === "/super" || pathname.startsWith("/super/")) {
    return role === "SUPERADMIN" ? safePath : null;
  }
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/head" ||
    pathname.startsWith("/head/")
  ) {
    return role === "SUPERADMIN" || role === "ADMIN" || role === "DEPT_HEAD" ? safePath : null;
  }
  if (pathname === "/teach" || pathname.startsWith("/teach/")) {
    return role === "SUPERADMIN" ||
      role === "ADMIN" ||
      role === "DEPT_HEAD" ||
      role === "INSTRUCTOR"
      ? safePath
      : null;
  }
  if (pathname === "/student" || pathname.startsWith("/student/")) {
    return role === "STUDENT" ? safePath : null;
  }
  if (pathname === "/change-password") {
    return safePath;
  }

  return null;
}
