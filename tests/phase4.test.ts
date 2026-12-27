import { describe, expect, it } from "vitest";
import { detectImageMimeFromBytes } from "@/lib/media-validation";
import { QUESTION_TYPES } from "@/lib/question-validation";
import { sanitizeRichText } from "@/lib/sanitize-html";

describe("Phase 4 question bank unit tests", () => {
  it("supports all 9 required question types from section 5", () => {
    expect(QUESTION_TYPES).toEqual([
      "SINGLE_CHOICE",
      "MULTIPLE_CHOICE",
      "TRUE_FALSE",
      "MATCHING",
      "ORDERING",
      "FILL_IN_BLANK",
      "NUMERIC",
      "SHORT_ANSWER",
      "ESSAY",
    ]);
  });

  it("sanitizes dangerous HTML while preserving safe formatting, code, math, and Amharic", () => {
    const dirty =
      '<p>አበበ <strong>bold</strong> <script>alert(1)</script><iframe src="x"></iframe>' +
      '<img src=x onerror="evil()"><code class="language-ts">x = 1</code>' +
      '<span class="math-inline">$a^2 + b^2$</span></p>';
    const clean = sanitizeRichText(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onerror");
    expect(clean).toContain("አበበ");
    expect(clean).toContain("<strong>bold</strong>");
    expect(clean).toContain('<code class="language-ts">x = 1</code>');
    expect(clean).toContain('<span class="math-inline">$a^2 + b^2$</span>');
  });

  it("verifies real image magic bytes (PNG, JPEG, WebP) and rejects fake files", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const fake = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x20, 0, 0, 0, 0, 0, 0, 0]);

    expect(detectImageMimeFromBytes(png)).toBe("image/png");
    expect(detectImageMimeFromBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");
    expect(detectImageMimeFromBytes(fake)).toBeNull();
  });
});
