import { describe, expect, it } from "vitest";
import { extractRequestMeta } from "@/lib/auth/audit";
import { verifyCsrfOrigin } from "@/lib/auth/csrf";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/auth/password";
import { canAccessDepartment, canManageAccountRole } from "@/lib/auth/permissions";
import { checkRateLimit, LAB_IP_LOGIN_LIMIT, resetRateLimitKey } from "@/lib/auth/rate-limit";
import {
  generateOpaqueToken,
  hashToken,
  roleHomePath,
  shouldUseSecureCookie,
} from "@/lib/auth/session";

describe("Phase 2 auth unit tests", () => {
  it("hashes and verifies passwords with Argon2id", async () => {
    const hash = await hashPassword("StrongPass2026");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "StrongPass2026")).toBe(true);
    expect(await verifyPassword(hash, "WrongPass2026")).toBe(false);
  });

  it("validates password strength rules", () => {
    expect(passwordSchema.safeParse("short1A").success).toBe(false);
    expect(passwordSchema.safeParse("alllowercase123").success).toBe(false);
    expect(passwordSchema.safeParse("NoNumberHere").success).toBe(false);
    expect(passwordSchema.safeParse("ValidPass123").success).toBe(true);
  });

  it("maps all 5 roles to distinct home paths", () => {
    expect(roleHomePath("SUPERADMIN")).toBe("/super/settings");
    expect(roleHomePath("ADMIN")).toBe("/admin");
    expect(roleHomePath("DEPT_HEAD")).toBe("/head");
    expect(roleHomePath("INSTRUCTOR")).toBe("/teach");
    expect(roleHomePath("STUDENT")).toBe("/student");
  });

  it("produces secure opaque tokens and deterministic SHA-256 hashes", () => {
    const t1 = generateOpaqueToken(32);
    const t2 = generateOpaqueToken(32);
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toBe(hashToken(t1));
    expect(hashToken(t1)).not.toBe(t1);
  });

  it("sets Secure cookie false on local HTTP and true on HTTPS", () => {
    expect(shouldUseSecureCookie(new Request("http://localhost:3000/api/v1/auth/login"))).toBe(
      false,
    );
    expect(shouldUseSecureCookie(new Request("https://quiz.wptc.local/api/v1/auth/login"))).toBe(
      true,
    );
    expect(
      shouldUseSecureCookie(
        new Request("http://internal:3000/api/v1/auth/login", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(true);
  });

  it("blocks cross-origin CSRF POST requests and allows same-origin", () => {
    const sameOrigin = new Request("http://localhost:3000/api/v1/auth/login", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    });
    expect(verifyCsrfOrigin(sameOrigin)).toBe(true);

    const crossOrigin = new Request("http://localhost:3000/api/v1/auth/login", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    });
    expect(verifyCsrfOrigin(crossOrigin)).toBe(false);

    const getReq = new Request("http://localhost:3000/api/v1/auth/me", {
      method: "GET",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    });
    expect(verifyCsrfOrigin(getReq)).toBe(true);
  });

  it("allows 500 students behind one IP to log in within 1 minute", () => {
    const key = `test:lab:${Date.now()}`;
    resetRateLimitKey(key);
    for (let i = 0; i < 500; i++) {
      expect(checkRateLimit(key, LAB_IP_LOGIN_LIMIT, 60_000).allowed).toBe(true);
    }
    const tightKey = `test:tight:${Date.now()}`;
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(false);
    resetRateLimitKey(key);
    resetRateLimitKey(tightKey);
  });

  it("restricts reset/unlock/management of ADMIN and SUPERADMIN to SUPERADMIN", () => {
    expect(canManageAccountRole("SUPERADMIN", "SUPERADMIN")).toBe(true);
    expect(canManageAccountRole("SUPERADMIN", "ADMIN")).toBe(true);
    expect(canManageAccountRole("SUPERADMIN", "STUDENT")).toBe(true);
    expect(canManageAccountRole("ADMIN", "SUPERADMIN")).toBe(false);
    expect(canManageAccountRole("ADMIN", "ADMIN")).toBe(false);
    expect(canManageAccountRole("ADMIN", "DEPT_HEAD")).toBe(true);
    expect(canManageAccountRole("ADMIN", "INSTRUCTOR")).toBe(true);
    expect(canManageAccountRole("ADMIN", "STUDENT")).toBe(true);
    expect(canManageAccountRole("DEPT_HEAD", "STUDENT")).toBe(false);
    expect(canManageAccountRole("INSTRUCTOR", "STUDENT")).toBe(false);
    expect(canManageAccountRole("STUDENT", "STUDENT")).toBe(false);
  });

  it("enforces own-department scope for DEPT_HEAD", () => {
    expect(canAccessDepartment("SUPERADMIN", null, "dept-a")).toBe(true);
    expect(canAccessDepartment("ADMIN", null, "dept-a")).toBe(true);
    expect(canAccessDepartment("DEPT_HEAD", "dept-a", "dept-a")).toBe(true);
    expect(canAccessDepartment("DEPT_HEAD", "dept-a", "dept-b")).toBe(false);
    expect(canAccessDepartment("DEPT_HEAD", null, "dept-a")).toBe(false);
    expect(canAccessDepartment("INSTRUCTOR", "dept-a", "dept-a")).toBe(false);
  });

  it("reads client IP only when TRUST_PROXY=true (trusted nginx proxy)", () => {
    const prev = process.env.TRUST_PROXY;
    try {
      const req = new Request("http://internal:3000/api/v1/auth/login", {
        headers: {
          "x-real-ip": "10.10.20.15",
          "x-forwarded-for": "1.2.3.4, 10.10.20.15",
        },
      });
      process.env.TRUST_PROXY = "false";
      expect(extractRequestMeta(req).ipAddress).toBeNull();

      process.env.TRUST_PROXY = "true";
      expect(extractRequestMeta(req).ipAddress).toBe("10.10.20.15");

      const xffOnly = new Request("http://internal:3000/api/v1/auth/login", {
        headers: { "x-forwarded-for": "spoofed.ip, 10.10.20.99" },
      });
      expect(extractRequestMeta(xffOnly).ipAddress).toBe("10.10.20.99");
    } finally {
      if (prev === undefined) {
        delete process.env.TRUST_PROXY;
      } else {
        process.env.TRUST_PROXY = prev;
      }
    }
  });

  it("handles CSRF checks and Secure cookies behind nginx over HTTPS", () => {
    const proxiedSameOrigin = new Request("http://app:3000/api/v1/auth/login", {
      method: "POST",
      headers: {
        host: "app:3000",
        "x-forwarded-host": "quiz.wptc.local",
        "x-forwarded-proto": "https",
        origin: "https://quiz.wptc.local",
      },
    });
    expect(verifyCsrfOrigin(proxiedSameOrigin)).toBe(true);
    expect(shouldUseSecureCookie(proxiedSameOrigin)).toBe(true);

    const proxiedCrossOrigin = new Request("http://app:3000/api/v1/auth/login", {
      method: "POST",
      headers: {
        host: "app:3000",
        "x-forwarded-host": "quiz.wptc.local",
        "x-forwarded-proto": "https",
        origin: "https://attacker.example",
      },
    });
    expect(verifyCsrfOrigin(proxiedCrossOrigin)).toBe(false);
  });
});
