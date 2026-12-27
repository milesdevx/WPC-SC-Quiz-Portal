import { describe, expect, it } from "vitest";
import { sanitizeSnapshotForStudent } from "@/lib/exam-engine";

describe("Phase 6 all 9 question types sanitization", () => {
  it("exposes shuffled matchChoices for MATCHING without revealing the pairs", () => {
    const payload = sanitizeSnapshotForStudent(
      {
        questionId: "m1",
        questionVersionId: "mv1",
        versionNo: 1,
        type: "MATCHING",
        stem: "Match the protocol to its port",
        marks: 4,
        options: [
          { optionKey: "A", text: "HTTP", matchTarget: "80" },
          { optionKey: "B", text: "HTTPS", matchTarget: "443" },
          { optionKey: "C", text: "SSH", matchTarget: "22" },
        ],
      },
      1,
    );

    // Must expose all 3 targets as a flat choice pool
    expect(payload.matchChoices).toBeDefined();
    expect(new Set(payload.matchChoices)).toEqual(new Set(["80", "443", "22"]));
    // Must NOT stay in the exact original order ["80", "443", "22"]
    expect(payload.matchChoices).not.toEqual(["80", "443", "22"]);
    // Must NOT attach matchTarget onto individual options
    expect(JSON.stringify(payload.options)).not.toContain("matchTarget");
    expect(JSON.stringify(payload.options)).not.toContain("443");
  });

  it("never delivers ORDERING items in the original/correct order", () => {
    for (let i = 0; i < 20; i++) {
      const payload = sanitizeSnapshotForStudent(
        {
          questionId: "o1",
          questionVersionId: "ov1",
          versionNo: 1,
          type: "ORDERING",
          stem: "Put steps in order",
          marks: 3,
          options: [
            { optionKey: "1", text: "First" },
            { optionKey: "2", text: "Second" },
            { optionKey: "3", text: "Third" },
          ],
        },
        1,
        ["1", "2", "3"], // Even if caller passed original order
      );
      expect(payload.options.map((o) => o.optionKey)).not.toEqual(["1", "2", "3"]);
    }
  });

  it("handles all remaining types cleanly without leaking keys", () => {
    const types = [
      "SINGLE_CHOICE",
      "MULTIPLE_CHOICE",
      "TRUE_FALSE",
      "FILL_IN_BLANK",
      "NUMERIC",
      "SHORT_ANSWER",
      "ESSAY",
    ];
    for (const type of types) {
      const payload = sanitizeSnapshotForStudent(
        {
          questionId: `q-${type}`,
          questionVersionId: `qv-${type}`,
          versionNo: 1,
          type,
          stem: `Stem for ${type}`,
          marks: 2,
          explanation: "HIDDEN",
          answerKeyJson: { expected: "secret" },
          options:
            type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE"
              ? [
                  { optionKey: "A", text: "Opt A", isCorrect: true },
                  { optionKey: "B", text: "Opt B", isCorrect: false },
                ]
              : [],
        },
        1,
      );
      const raw = JSON.stringify(payload);
      expect(raw).not.toContain("isCorrect");
      expect(raw).not.toContain("HIDDEN");
      expect(raw).not.toContain("secret");
    }
  });
});
