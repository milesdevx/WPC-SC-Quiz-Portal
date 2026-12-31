import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { COLLEGE_INFO, DEFAULT_SYSTEM_SETTINGS, INITIAL_DEPARTMENTS } from "@/lib/constants";
import { cn } from "@/lib/utils";

describe("Phase 1 foundation utilities", () => {
  it("contains all 9 WPTC-SC departments with unique codes", () => {
    expect(INITIAL_DEPARTMENTS).toHaveLength(9);
    const codes = new Set(INITIAL_DEPARTMENTS.map((d) => d.code));
    expect(codes.size).toBe(9);
  });

  it("defaults self-registration to disabled and timezone to Africa/Addis_Ababa", () => {
    expect(DEFAULT_SYSTEM_SETTINGS.selfRegistrationEnabled).toBe(false);
    expect(DEFAULT_SYSTEM_SETTINGS.examGraceSeconds).toBe(10);
    expect(COLLEGE_INFO.timezone).toBe("Africa/Addis_Ababa");
  });

  it("merges Tailwind classes cleanly with cn()", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("formats API errors consistently", async () => {
    const response = apiError(403, "FORBIDDEN", "Not allowed");
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Not allowed",
      },
    });
  });

  it("formats Zod validation errors into field map", async () => {
    const schema = z.object({
      email: z.string().email(),
      name: z.string().min(2),
    });
    const parsed = schema.safeParse({ email: "bad", name: "a" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const response = zodValidationError(parsed.error);
      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.fields.email).toBeDefined();
      expect(body.error.fields.name).toBeDefined();
    }
  });
});
