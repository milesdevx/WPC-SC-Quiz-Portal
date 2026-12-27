import { describe, expect, it } from "vitest";
import {
  checkRateLimit,
  isRateLimited,
  LAB_IP_FAILED_LOGIN_LIMIT,
  resetRateLimitKey,
} from "@/lib/auth/rate-limit";
import {
  ACCESS_CODE_MAX_ATTEMPTS,
  ACCESS_CODE_WINDOW_MS,
  computeAttemptDeadline,
  isWithinSubmissionDeadline,
  sanitizeSnapshotForStudent,
} from "@/lib/exam-engine";

describe("Phase 6 exam engine unit tests", () => {
  it("computes server-owned deadline as min(start + duration + extra, quiz close)", () => {
    const start = new Date("2026-10-01T08:00:00Z");
    const farClose = new Date("2026-10-01T12:00:00Z");
    const nearClose = new Date("2026-10-01T08:25:00Z");

    expect(computeAttemptDeadline(start, 30, 10, farClose).toISOString()).toBe(
      "2026-10-01T08:40:00.000Z",
    );
    expect(computeAttemptDeadline(start, 30, 10, nearClose).toISOString()).toBe(
      "2026-10-01T08:25:00.000Z",
    );
  });

  it("enforces 10-second grace window on answer submissions", () => {
    const deadline = new Date("2026-10-01T09:00:00Z");
    expect(isWithinSubmissionDeadline(deadline, new Date("2026-10-01T09:00:09Z"))).toBe(true);
    expect(isWithinSubmissionDeadline(deadline, new Date("2026-10-01T09:00:10Z"))).toBe(true);
    expect(isWithinSubmissionDeadline(deadline, new Date("2026-10-01T09:00:11Z"))).toBe(false);
  });

  it("strictly strips correct answers, weights, answer keys, match targets, and explanations", () => {
    const payload = sanitizeSnapshotForStudent(
      {
        questionId: "q1",
        questionVersionId: "qv1",
        versionNo: 1,
        type: "SINGLE_CHOICE",
        stem: "2 + 2 = ?",
        marks: 2,
        explanation: "SECRET EXPLANATION",
        answerKeyJson: { answer: 4 },
        options: [
          { optionKey: "A", text: "3", isCorrect: false, weight: 0, matchTarget: "x" },
          { optionKey: "B", text: "4", isCorrect: true, weight: 100, matchTarget: "y" },
        ],
      },
      1,
      ["B", "A"],
    );

    const json = JSON.stringify(payload);
    expect(json).not.toContain("isCorrect");
    expect(json).not.toContain("SECRET EXPLANATION");
    expect(json).not.toContain("answerKeyJson");
    expect(json).not.toContain("matchTarget");
    expect(json).not.toContain("weight");
    expect(payload.options.map((o) => o.optionKey)).toEqual(["B", "A"]);
  });

  it("limits repeated access code guessing attempts", () => {
    const key = `test:access_code:${Date.now()}`;
    resetRateLimitKey(key);
    for (let i = 0; i < ACCESS_CODE_MAX_ATTEMPTS; i++) {
      expect(checkRateLimit(key, ACCESS_CODE_MAX_ATTEMPTS, ACCESS_CODE_WINDOW_MS).allowed).toBe(
        true,
      );
    }
    expect(checkRateLimit(key, ACCESS_CODE_MAX_ATTEMPTS, ACCESS_CODE_WINDOW_MS).allowed).toBe(
      false,
    );
    resetRateLimitKey(key);
  });

  it("drives shared-IP limit only from FAILED logins so 500 valid logins never get 429", () => {
    const ipFailKey = `test:ip_fail:${Date.now()}`;
    resetRateLimitKey(ipFailKey);

    for (let i = 0; i < 500; i++) {
      expect(isRateLimited(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, 60_000).allowed).toBe(true);
    }

    for (let i = 0; i < LAB_IP_FAILED_LOGIN_LIMIT; i++) {
      checkRateLimit(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, 60_000);
    }
    expect(isRateLimited(ipFailKey, LAB_IP_FAILED_LOGIN_LIMIT, 60_000).allowed).toBe(false);
    resetRateLimitKey(ipFailKey);
  });
});
