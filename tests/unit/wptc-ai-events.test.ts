import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRequireApiRole, mockCheckCsrf } = vi.hoisted(() => ({
  mockDb: {
    attempt: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    attemptEvent: {
      findFirst: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
    },
    setting: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    $transaction: vi.fn(),
  },
  mockRequireApiRole: vi.fn(),
  mockCheckCsrf: vi.fn().mockReturnValue(null),
}));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));

import { POST as recordEventPost } from "@/app/api/v1/attempts/[id]/events/route";
import {
  expressionForMood,
  formatCompanionText,
  resolveCompanionName,
  WPTC_AI_MESSAGES,
} from "@/lib/i18n/exam-messages";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";

describe("WPTC AI & tab-switch monitoring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: "stu-1", role: "STUDENT" } },
      error: null,
    });
    mockCheckCsrf.mockReturnValue(null);
    mockDb.setting.findUnique.mockResolvedValue(null);
    mockDb.$transaction.mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops));
  });

  it("resolves companion name strictly from registered gender with WPTC AI fallback", () => {
    expect(resolveCompanionName("MALE")).toBe("ፈታኝ");
    expect(resolveCompanionName("male")).toBe("ፈታኝ");
    expect(resolveCompanionName("M")).toBe("ፈታኝ");
    expect(resolveCompanionName("FEMALE")).toBe("ፈቷኛ");
    expect(resolveCompanionName("female")).toBe("ፈቷኛ");
    expect(resolveCompanionName("F")).toBe("ፈቷኛ");
    expect(resolveCompanionName(null)).toBe("WPTC AI");
    expect(resolveCompanionName(undefined)).toBe("WPTC AI");
    expect(resolveCompanionName("")).toBe("WPTC AI");
    expect(resolveCompanionName("OTHER")).toBe("WPTC AI");

    expect(formatCompanionText(WPTC_AI_MESSAGES.en.messages.greeting, "ፈታኝ")).toBe(
      "Hello! I'm ፈታኝ. Good luck with your examination!",
    );
    expect(formatCompanionText(WPTC_AI_MESSAGES.am.messages.tab_switch, "ፈቷኛ")).toContain("ፈቷኛ:");
  });

  it("maps every real examination event to the correct WPTC AI expression", () => {
    expect(expressionForMood("greeting")).toBe("happy");
    expect(expressionForMood("answering")).toBe("thinking");
    expect(expressionForMood("answer_saved")).toBe("happy");
    expect(expressionForMood("tab_switch")).toBe("warning");
    expect(expressionForMood("repeated_tab_switch")).toBe("warning");
    expect(expressionForMood("welcome_back")).toBe("happy");
    expect(expressionForMood("offline")).toBe("sad");
    expect(expressionForMood("reconnected")).toBe("happy");
    expect(expressionForMood("low_time")).toBe("surprised");
    expect(expressionForMood("sleeping")).toBe("sleeping");
    expect(expressionForMood("finish_review")).toBe("thinking");
    expect(expressionForMood("submitting_exam")).toBe("thinking");
    expect(expressionForMood("submit_failed")).toBe("sad");
    expect(expressionForMood("finish_unanswered")).toBe("warning");
    expect(expressionForMood("finish_return")).toBe("happy");
    expect(expressionForMood("submitted")).toBe("very_happy");
    expect(expressionForMood("auto_submitted")).toBe("very_happy");
  });

  it("uses WPTC AI consistently across English and Amharic messages", () => {
    expect(WPTC_AI_MESSAGES.en.assistantName).toBe("WPTC AI");
    expect(WPTC_AI_MESSAGES.am.assistantName).toBe("WPTC AI");
    expect(WPTC_AI_MESSAGES.en.messages.greeting).toBe(
      "Hello! I'm WPTC AI. Good luck with your examination!",
    );
    expect(WPTC_AI_MESSAGES.en.messages.reminder).toContain("WPTC AI");
    expect(WPTC_AI_MESSAGES.en.messages.answer_saved).toBe("Great! Keep going!");
    expect(WPTC_AI_MESSAGES.en.messages.answering).toBe("Take your time.");
    expect(WPTC_AI_MESSAGES.en.messages.offline).toBe(
      "Connection lost. Your saved answers are being protected.",
    );
    expect(WPTC_AI_MESSAGES.en.messages.tab_switch).toContain(
      "suspicious activity has been recorded",
    );
    expect(WPTC_AI_MESSAGES.en.messages.welcome_back).toBe("Welcome back! Continue your exam.");
    expect(WPTC_AI_MESSAGES.en.messages.low_time).toBe("Time is running out. Review your answers.");
    expect(WPTC_AI_MESSAGES.en.messages.submitted).toBe(
      "Excellent! Your examination has been submitted.",
    );
    expect(WPTC_AI_MESSAGES.en.messages.auto_submitted).toBe(
      "Your examination time has expired. Your answers have been submitted.",
    );
    expect(WPTC_AI_MESSAGES.am.messages.greeting).toContain("WPTC AI");
    expect(WPTC_AI_MESSAGES.am.messages.reminder).toContain("WPTC AI");
    expect(WPTC_AI_MESSAGES.am.messages.tab_switch).toContain("WPTC AI");
    expect(WPTC_AI_MESSAGES.am.messages.offline.length).toBeGreaterThan(5);
    expect(WPTC_AI_MESSAGES.am.messages.sleeping.length).toBeGreaterThan(5);
    expect(WPTC_AI_MESSAGES.am.privacyNote).toContain("ካሜራ");

    const serialized = JSON.stringify(WPTC_AI_MESSAGES);
    expect(serialized).not.toMatch(/mino|ሚኖ/i);
  });

  it("records a tab-switch event with server timestamp and updates lastActivityAt", async () => {
    const serverTime = new Date("2027-01-01T08:50:00.000Z");
    mockDb.attempt.findUnique.mockResolvedValue({
      id: ATTEMPT_ID,
      quizId: "quiz-1",
      studentId: "stu-1",
      status: "IN_PROGRESS",
    });
    mockDb.attemptEvent.findFirst.mockResolvedValue(null);
    mockDb.attemptEvent.create.mockResolvedValue({ id: "ev-1", occurredAt: serverTime });
    mockDb.attempt.update.mockResolvedValue({ id: ATTEMPT_ID });
    mockDb.attemptEvent.count.mockResolvedValue(2);

    const req = new Request(`http://10.197.3.32/api/v1/attempts/${ATTEMPT_ID}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "TAB_SWITCH", metadata: { trigger: "visibilitychange" } }),
    });
    const res = await recordEventPost(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toEqual({
      ok: true,
      recorded: true,
      occurredAt: serverTime.toISOString(),
      tabSwitchCount: 2,
    });
    expect(mockDb.attempt.update).toHaveBeenCalledOnce();
    expect(mockDb.attempt.update.mock.calls[0]?.[0]?.data).not.toHaveProperty("status");
  });

  it("deduplicates rapid duplicate TAB_SWITCH / WINDOW_BLUR events", async () => {
    const recent = new Date("2027-01-01T08:50:00.000Z");
    mockDb.attempt.findUnique.mockResolvedValue({
      id: ATTEMPT_ID,
      quizId: "quiz-1",
      studentId: "stu-1",
      status: "IN_PROGRESS",
    });
    mockDb.attemptEvent.findFirst.mockResolvedValue({ id: "ev-1", occurredAt: recent });
    mockDb.attemptEvent.count.mockResolvedValue(1);

    const req = new Request(`http://10.197.3.32/api/v1/attempts/${ATTEMPT_ID}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "WINDOW_BLUR", metadata: { trigger: "blur" } }),
    });
    const res = await recordEventPost(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.deduplicated).toBe(true);
    expect(data.recorded).toBe(false);
    expect(data.tabSwitchCount).toBe(1);
    expect(mockDb.attemptEvent.create).not.toHaveBeenCalled();
  });

  it("blocks recording events on another student's attempt", async () => {
    mockDb.attempt.findUnique.mockResolvedValue({
      id: ATTEMPT_ID,
      studentId: "other-student",
      status: "IN_PROGRESS",
    });

    const req = new Request(`http://10.197.3.32/api/v1/attempts/${ATTEMPT_ID}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "TAB_SWITCH" }),
    });
    const res = await recordEventPost(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(403);
    expect(mockDb.attemptEvent.create).not.toHaveBeenCalled();
  });

  it("skips recording new suspicious activity events when monitoring is OFF while preserving historical count", async () => {
    mockDb.attempt.findUnique.mockResolvedValue({
      id: ATTEMPT_ID,
      quizId: "quiz-off",
      studentId: "stu-1",
      status: "IN_PROGRESS",
    });
    mockDb.setting.findUnique.mockResolvedValueOnce({ valueJson: { enabled: false } });
    mockDb.attemptEvent.count.mockResolvedValueOnce(3);

    const req = new Request(`http://10.197.3.32/api/v1/attempts/${ATTEMPT_ID}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "TAB_SWITCH" }),
    });
    const res = await recordEventPost(req, { params: Promise.resolve({ id: ATTEMPT_ID }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      ok: true,
      recorded: false,
      monitoringDisabled: true,
      tabSwitchCount: 3,
    });
    expect(mockDb.attemptEvent.create).not.toHaveBeenCalled();
  });
});
