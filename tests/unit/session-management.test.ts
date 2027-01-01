import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";

vi.mock("@/lib/db", () => ({
  db: {},
}));

import { isSafeRelativePath, resolveSafeNextPath } from "@/lib/auth/safe-redirect";
import {
  CONCURRENT_LOGIN_IDLE_MS,
  extractSessionTokenFromRequest,
  getSessionStateFromToken,
  hashToken,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
} from "@/lib/auth/session";
import { cleanupExpiredSessions } from "@/worker/jobs";

describe("Session management audit", () => {
  it("extracts session token safely from Cookie headers", () => {
    const req = new Request("http://10.197.3.32/api/v1/auth/login", {
      headers: {
        cookie: `theme=dark; ${SESSION_COOKIE_NAME}=abc%2F123_xyz; other=1`,
      },
    });
    expect(extractSessionTokenFromRequest(req)).toBe("abc/123_xyz");
    expect(extractSessionTokenFromRequest(new Request("http://10.197.3.32/"))).toBeUndefined();
  });

  it("hashes session tokens deterministically without storing raw tokens", () => {
    const raw = "secret-session-token-value";
    const h1 = hashToken(raw);
    const h2 = hashToken(raw);
    expect(h1).toBe(h2);
    expect(h1).not.toContain(raw);
    expect(h1).toHaveLength(64);
  });

  it("sets Secure cookie flag strictly based on HTTPS proxy or protocol", () => {
    const httpReq = new Request("http://internal:3000/api/v1/auth/login", {
      headers: { "x-forwarded-proto": "http" },
    });
    const httpsReq = new Request("http://internal:3000/api/v1/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(shouldUseSecureCookie(httpReq)).toBe(false);
    expect(shouldUseSecureCookie(httpsReq)).toBe(true);
  });

  it("returns missing state for empty or short session tokens without querying DB", async () => {
    expect(await getSessionStateFromToken(undefined)).toEqual({
      status: "missing",
      session: null,
    });
    expect(await getSessionStateFromToken("short")).toEqual({
      status: "missing",
      session: null,
    });
  });

  it("sets concurrent-login idle timeout to 10 seconds for fast recovery", () => {
    expect(CONCURRENT_LOGIN_IDLE_MS).toBe(10_000);
  });

  it("cleans up only long-expired or long-revoked Session rows", async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 12 });
    const prismaMock = {
      session: { deleteMany },
    } as unknown as PrismaClient;

    const deleted = await cleanupExpiredSessions(prismaMock, 7);
    expect(deleted).toBe(12);
    expect(deleteMany).toHaveBeenCalledOnce();
    const where = deleteMany.mock.calls[0]?.[0]?.where;
    expect(where.OR).toHaveLength(2);
    expect(where.OR[0]).toHaveProperty("expiresAt.lt");
    expect(where.OR[1]).toHaveProperty("revokedAt.not", null);
    expect(where.OR[1]).toHaveProperty("revokedAt.lt");
  });

  it("validates safe relative post-login redirects and enforces role boundaries", () => {
    expect(isSafeRelativePath("/student/quizzes")).toBe("/student/quizzes");
    expect(isSafeRelativePath("/admin/users?tab=active")).toBe("/admin/users?tab=active");
    expect(isSafeRelativePath("https://evil.example/phish")).toBeNull();
    expect(isSafeRelativePath("//evil.example")).toBeNull();
    expect(isSafeRelativePath("/\\evil.example")).toBeNull();
    expect(isSafeRelativePath("/login")).toBeNull();
    expect(isSafeRelativePath("/api/v1/users")).toBeNull();

    expect(resolveSafeNextPath("/student/quizzes", "STUDENT")).toBe("/student/quizzes");
    expect(resolveSafeNextPath("/super/settings", "STUDENT")).toBeNull();
    expect(resolveSafeNextPath("/admin/users", "STUDENT")).toBeNull();
    expect(resolveSafeNextPath("/super/settings", "ADMIN")).toBeNull();
    expect(resolveSafeNextPath("/super/settings", "SUPERADMIN")).toBe("/super/settings");
    expect(resolveSafeNextPath("/teach/quizzes/new", "INSTRUCTOR")).toBe("/teach/quizzes/new");
    expect(resolveSafeNextPath("/teach/quizzes/new", "STUDENT")).toBeNull();
    expect(resolveSafeNextPath("/unknown-path", "SUPERADMIN")).toBeNull();
  });
});
