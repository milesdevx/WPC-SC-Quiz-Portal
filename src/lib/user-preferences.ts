import { z } from "zod";
import type { PrismaClient, Role } from "@/generated/prisma/client";

const ROLE_HOME_PATHS: Record<Role, string> = {
  SUPERADMIN: "/super",
  ADMIN: "/admin",
  DEPT_HEAD: "/head",
  INSTRUCTOR: "/teach",
  STUDENT: "/student",
};

export type InterfaceDensity = "compact" | "default" | "large";

export interface UserPreferences {
  preferredLocale: "en" | "am";
  theme: "light" | "dark";
  sidebarOpen: boolean;
  density: InterfaceDensity;
  wptcAiEnabled: boolean;
  lastVisitedPath: string | null;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  preferredLocale: "en",
  theme: "light",
  sidebarOpen: true,
  density: "default",
  wptcAiEnabled: true,
  lastVisitedPath: null,
};

const BLOCKED_PREFIXES = [
  "/api",
  "/login",
  "/logout",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/change-password",
  "/forbidden",
];

const SENSITIVE_QUERY_KEYS = new Set([
  "password",
  "newpassword",
  "confirmpassword",
  "token",
  "code",
  "accesscode",
  "secret",
  "csrf",
]);

const ROLE_ALLOWED_PREFIXES: Record<Role, string[]> = {
  SUPERADMIN: ["/super", "/admin", "/profile", "/change-password", "/notifications"],
  ADMIN: ["/admin", "/profile", "/change-password", "/notifications"],
  DEPT_HEAD: [
    "/head",
    "/admin/academic",
    "/admin/users",
    "/teach/questions",
    "/teach/quizzes",
    "/profile",
    "/change-password",
    "/notifications",
  ],
  INSTRUCTOR: ["/teach", "/profile", "/change-password", "/notifications"],
  STUDENT: ["/student", "/profile", "/change-password", "/notifications"],
};

export const patchPreferencesSchema = z.object({
  preferredLocale: z.enum(["en", "am"]).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  sidebarOpen: z.boolean().optional(),
  density: z.enum(["compact", "default", "large"]).optional(),
  wptcAiEnabled: z.boolean().optional(),
  lastVisitedPath: z.string().max(512).nullable().optional(),
});

function prefsKey(userId: string): string {
  return `user_prefs:${userId}`;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

/**
 * Ensures a saved path is a safe internal relative URL with no sensitive query params
 * and is not an authentication/error/API page.
 */
export function sanitizeLastVisitedPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (hasControlChar(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "http://localhost");
  } catch {
    return null;
  }

  if (parsed.origin !== "http://localhost") return null;

  const pathname = parsed.pathname;
  if (pathname === "/") return null;
  if (pathname.startsWith("/student/attempts/")) return null;
  if (BLOCKED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  const safeParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) continue;
    safeParams.append(key, value);
  }

  const qs = safeParams.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Checks whether a sanitized path belongs to a route prefix authorized for the given role.
 * Never replaces page-level server authorization — only prevents restoring forbidden routes.
 */
export function isPathAllowedForRole(role: Role, path: string): boolean {
  const sanitized = sanitizeLastVisitedPath(path);
  if (!sanitized) return false;

  const pathname = sanitized.split("?")[0] ?? "";
  const allowed = ROLE_ALLOWED_PREFIXES[role] ?? [];
  return allowed.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function getUserPreferences(
  prisma: Pick<PrismaClient, "setting" | "user">,
  userId: string,
): Promise<UserPreferences> {
  const [row, user] = await Promise.all([
    prisma.setting.findUnique({
      where: { key: prefsKey(userId) },
      select: { valueJson: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { preferredLocale: true },
    }),
  ]);

  const raw =
    row && typeof row.valueJson === "object" && row.valueJson !== null
      ? (row.valueJson as Partial<UserPreferences>)
      : {};

  const locale =
    raw.preferredLocale === "am" || raw.preferredLocale === "en"
      ? raw.preferredLocale
      : user?.preferredLocale === "am"
        ? "am"
        : "en";

  const theme = raw.theme === "dark" ? "dark" : "light";
  const sidebarOpen = typeof raw.sidebarOpen === "boolean" ? raw.sidebarOpen : true;
  const density: InterfaceDensity =
    raw.density === "compact" || raw.density === "large" ? raw.density : "default";
  const wptcAiEnabled = typeof raw.wptcAiEnabled === "boolean" ? raw.wptcAiEnabled : true;
  const lastVisitedPath = sanitizeLastVisitedPath(raw.lastVisitedPath);

  return {
    preferredLocale: locale,
    theme,
    sidebarOpen,
    density,
    wptcAiEnabled,
    lastVisitedPath,
  };
}

export async function updateUserPreferences(
  prisma: Pick<PrismaClient, "setting" | "user">,
  userId: string,
  role: Role,
  patch: z.infer<typeof patchPreferencesSchema>,
): Promise<UserPreferences> {
  const current = await getUserPreferences(prisma, userId);

  let nextLastVisitedPath = current.lastVisitedPath;
  if (patch.lastVisitedPath !== undefined) {
    if (patch.lastVisitedPath === null) {
      nextLastVisitedPath = null;
    } else {
      const sanitized = sanitizeLastVisitedPath(patch.lastVisitedPath);
      if (sanitized && isPathAllowedForRole(role, sanitized)) {
        nextLastVisitedPath = sanitized;
      }
    }
  }

  const next: UserPreferences = {
    preferredLocale: patch.preferredLocale ?? current.preferredLocale,
    theme: patch.theme ?? current.theme,
    sidebarOpen: patch.sidebarOpen ?? current.sidebarOpen,
    density: patch.density ?? current.density,
    wptcAiEnabled: patch.wptcAiEnabled ?? current.wptcAiEnabled,
    lastVisitedPath: nextLastVisitedPath,
  };

  await prisma.setting.upsert({
    where: { key: prefsKey(userId) },
    update: {
      valueJson: next as unknown as object,
      description: "Per-user interface preferences and last authorized page.",
    },
    create: {
      key: prefsKey(userId),
      valueJson: next as unknown as object,
      description: "Per-user interface preferences and last authorized page.",
    },
  });

  if (patch.preferredLocale) {
    await prisma.user.update({
      where: { id: userId },
      data: { preferredLocale: patch.preferredLocale },
    });
  }

  return next;
}

/**
 * Determines the safe server-validated redirect target after login:
 * 1. Forced password change always takes priority.
 * 2. Students always land on the normal Student Dashboard (never auto-launched
 *    into an unfinished quiz — they manually select their course and click Resume Quiz).
 * 3. Saved lastVisitedPath if sanitized and allowed for the user's current role.
 * 4. Default role dashboard.
 */
export async function resolvePostLoginRedirect(params: {
  prisma: Pick<PrismaClient, "setting" | "user" | "attempt">;
  userId: string;
  role: Role;
  mustChangePassword: boolean;
}): Promise<string> {
  if (params.mustChangePassword) {
    return "/change-password";
  }

  if (params.role === "STUDENT") {
    return ROLE_HOME_PATHS.STUDENT;
  }

  const prefs = await getUserPreferences(params.prisma, params.userId);
  if (prefs.lastVisitedPath && isPathAllowedForRole(params.role, prefs.lastVisitedPath)) {
    return prefs.lastVisitedPath;
  }

  return ROLE_HOME_PATHS[params.role] ?? "/";
}
