import { describe, expect, it } from "vitest";
import { verifyCsrfOrigin } from "@/lib/auth/csrf";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/auth/password";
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

  it("uses a lab-safe high IP limit so a computer lab is not blocked", () => {
    const key = `test:lab:${Date.now()}`;
    resetRateLimitKey(key);
    for (let i = 0; i < 60; i++) {
      expect(checkRateLimit(key, LAB_IP_LOGIN_LIMIT, 60_000).allowed).toBe(true);
    }
    const tightKey = `test:tight:${Date.now()}`;
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(tightKey, 2, 60_000).allowed).toBe(false);
    resetRateLimitKey(key);
    resetRateLimitKey(tightKey);
  });
});
