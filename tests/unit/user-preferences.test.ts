import { describe, expect, it, vi } from "vitest";
import type { PrismaClient, Role } from "@/generated/prisma/client";
import {
  getUserPreferences,
  isPathAllowedForRole,
  resolvePostLoginRedirect,
  sanitizeLastVisitedPath,
  updateUserPreferences,
} from "@/lib/user-preferences";

function createInMemoryPrisma() {
  const settings = new Map<string, unknown>();
  const users = new Map<string, { preferredLocale: string }>();
  let activeAttempt: { id: string } | null = null;

  const prisma = {
    setting: {
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
        const val = settings.get(where.key);
        return val !== undefined ? { valueJson: val } : null;
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { key: string };
          create: { valueJson: unknown };
          update: { valueJson: unknown };
        }) => {
          settings.set(where.key, settings.has(where.key) ? update.valueJson : create.valueJson);
          return { key: where.key, valueJson: settings.get(where.key) };
        },
      ),
    },
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return users.get(where.id) ?? null;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { preferredLocale?: string } }) => {
          const prev = users.get(where.id) ?? { preferredLocale: "en" };
          users.set(where.id, {
            preferredLocale: data.preferredLocale ?? prev.preferredLocale,
          });
          return users.get(where.id);
        },
      ),
    },
    attempt: {
      findFirst: vi.fn(async () => activeAttempt),
    },
  };

  return {
    prisma: prisma as unknown as Pick<PrismaClient, "setting" | "user" | "attempt">,
    setActiveAttempt(attempt: { id: string } | null) {
      activeAttempt = attempt;
    },
  };
}

describe("user-preferences", () => {
  it("sanitizes invalid, external, auth, and sensitive query params", () => {
    expect(sanitizeLastVisitedPath("https://evil.example/admin")).toBeNull();
    expect(sanitizeLastVisitedPath("//evil.example/admin")).toBeNull();
    expect(sanitizeLastVisitedPath("/login")).toBeNull();
    expect(sanitizeLastVisitedPath("/change-password")).toBeNull();
    expect(sanitizeLastVisitedPath("/api/v1/users")).toBeNull();
    expect(sanitizeLastVisitedPath("/")).toBeNull();
    expect(sanitizeLastVisitedPath("/admin/users?role=STUDENT&token=secret123&page=2")).toBe(
      "/admin/users?role=STUDENT&page=2",
    );
  });

  it("enforces role-based route allowlists for all five roles", () => {
    expect(isPathAllowedForRole("SUPERADMIN", "/super/health")).toBe(true);
    expect(isPathAllowedForRole("ADMIN", "/super/health")).toBe(false);
    expect(isPathAllowedForRole("ADMIN", "/admin/users?page=2")).toBe(true);
    expect(isPathAllowedForRole("DEPT_HEAD", "/head/approvals")).toBe(true);
    expect(isPathAllowedForRole("DEPT_HEAD", "/admin/users")).toBe(true);
    expect(isPathAllowedForRole("DEPT_HEAD", "/super/settings")).toBe(false);
    expect(isPathAllowedForRole("INSTRUCTOR", "/teach/questions")).toBe(true);
    expect(isPathAllowedForRole("INSTRUCTOR", "/student/results")).toBe(false);
    expect(isPathAllowedForRole("STUDENT", "/student/quizzes")).toBe(true);
    expect(isPathAllowedForRole("STUDENT", "/teach")).toBe(false);
  });

  it("isolates preferences per user account", async () => {
    const { prisma } = createInMemoryPrisma();

    await updateUserPreferences(prisma, "user-a", "INSTRUCTOR", {
      preferredLocale: "am",
      theme: "dark",
      sidebarOpen: false,
      density: "compact",
      lastVisitedPath: "/teach/questions",
    });

    await updateUserPreferences(prisma, "user-b", "STUDENT", {
      preferredLocale: "en",
      theme: "light",
      sidebarOpen: true,
      density: "large",
      lastVisitedPath: "/student/results",
    });

    const prefsA = await getUserPreferences(prisma, "user-a");
    const prefsB = await getUserPreferences(prisma, "user-b");

    expect(prefsA).toEqual({
      preferredLocale: "am",
      theme: "dark",
      sidebarOpen: false,
      density: "compact",
      wptcAiEnabled: true,
      lastVisitedPath: "/teach/questions",
    });
    expect(prefsB).toEqual({
      preferredLocale: "en",
      theme: "light",
      sidebarOpen: true,
      density: "large",
      wptcAiEnabled: true,
      lastVisitedPath: "/student/results",
    });
  });

  it("falls back to the role dashboard on first login for all five roles", async () => {
    const { prisma } = createInMemoryPrisma();
    const expected: Record<Role, string> = {
      SUPERADMIN: "/super",
      ADMIN: "/admin",
      DEPT_HEAD: "/head",
      INSTRUCTOR: "/teach",
      STUDENT: "/student",
    };

    for (const [role, home] of Object.entries(expected) as Array<[Role, string]>) {
      const target = await resolvePostLoginRedirect({
        prisma,
        userId: `first-${role}`,
        role,
        mustChangePassword: false,
      });
      expect(target).toBe(home);
    }
  });

  it("restores last visited page only if still authorized for the role", async () => {
    const { prisma } = createInMemoryPrisma();
    await updateUserPreferences(prisma, "u-1", "ADMIN", {
      lastVisitedPath: "/admin/academic?tab=courses",
    });

    const allowed = await resolvePostLoginRedirect({
      prisma,
      userId: "u-1",
      role: "ADMIN",
      mustChangePassword: false,
    });
    expect(allowed).toBe("/admin/academic?tab=courses");

    // If the user's role is later downgraded to STUDENT, fallback to /student
    const downgraded = await resolvePostLoginRedirect({
      prisma,
      userId: "u-1",
      role: "STUDENT",
      mustChangePassword: false,
    });
    expect(downgraded).toBe("/student");
  });

  it("prioritizes mustChangePassword and sends STUDENT to /student without auto-launching active attempts", async () => {
    const { prisma, setActiveAttempt } = createInMemoryPrisma();
    await updateUserPreferences(prisma, "stu-1", "STUDENT", {
      lastVisitedPath: "/student/results",
    });

    setActiveAttempt({ id: "attempt-99" });

    expect(
      await resolvePostLoginRedirect({
        prisma,
        userId: "stu-1",
        role: "STUDENT",
        mustChangePassword: true,
      }),
    ).toBe("/change-password");

    expect(
      await resolvePostLoginRedirect({
        prisma,
        userId: "stu-1",
        role: "STUDENT",
        mustChangePassword: false,
      }),
    ).toBe("/student");
  });

  it("defaults wptcAiEnabled to true and persists student ON/OFF preference", async () => {
    const { prisma } = createInMemoryPrisma();
    const initial = await getUserPreferences(prisma, "stu-ai");
    expect(initial.wptcAiEnabled).toBe(true);

    await updateUserPreferences(prisma, "stu-ai", "STUDENT", { wptcAiEnabled: false });
    const afterOff = await getUserPreferences(prisma, "stu-ai");
    expect(afterOff.wptcAiEnabled).toBe(false);

    await updateUserPreferences(prisma, "stu-ai", "STUDENT", { wptcAiEnabled: true });
    const afterOn = await getUserPreferences(prisma, "stu-ai");
    expect(afterOn.wptcAiEnabled).toBe(true);
  });
});
