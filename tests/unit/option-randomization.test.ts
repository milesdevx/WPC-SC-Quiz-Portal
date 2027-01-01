import { describe, expect, it } from "vitest";
import {
  getOptionDisplayLabel,
  type RawQuestionSnapshot,
  sanitizeSnapshotForStudent,
  shuffleArray,
} from "@/lib/exam-engine";
import { gradeQuestionAnswer } from "@/lib/grading-engine";

const SAMPLE_SINGLE_SNAPSHOT: RawQuestionSnapshot = {
  questionId: "q-1",
  questionVersionId: "qv-1",
  versionNo: 1,
  type: "SINGLE_CHOICE",
  stem: "Which protocol secures HTTP?",
  marks: 2,
  explanation: "HTTPS uses TLS encryption.",
  options: [
    { optionKey: "A", text: "FTP", isCorrect: false },
    { optionKey: "B", text: "Telnet", isCorrect: false },
    { optionKey: "C", text: "HTTPS", isCorrect: true },
    { optionKey: "D", text: "SMTP", isCorrect: false },
  ],
};

describe("Randomized answer choices with preserved A, B, C, D labels", () => {
  it("maps display positions sequentially to A, B, C, D, E, F and beyond", () => {
    expect([0, 1, 2, 3, 4, 5].map(getOptionDisplayLabel)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(getOptionDisplayLabel(25)).toBe("Z");
    expect(getOptionDisplayLabel(26)).toBe("AA");
  });

  it("preserves exact option set with no duplicates or missing choices when shuffling", () => {
    const original = ["A", "B", "C", "D", "E", "F"];
    for (let i = 0; i < 20; i += 1) {
      const shuffled = shuffleArray(original);
      expect(shuffled).toHaveLength(original.length);
      expect([...shuffled].sort()).toEqual([...original].sort());
    }
  });

  it("preserves stored shuffled optionOrder while assigning sequential A, B, C, D display labels", () => {
    const storedOrder = ["C", "A", "D", "B"];
    const sanitized = sanitizeSnapshotForStudent(SAMPLE_SINGLE_SNAPSHOT, 1, storedOrder);

    // Content order matches storedOrder exactly (consistent across refreshes & recovery)
    expect(sanitized.options.map((o) => o.optionKey)).toEqual(["C", "A", "D", "B"]);
    expect(sanitized.options.map((o) => o.text)).toEqual(["HTTPS", "FTP", "SMTP", "Telnet"]);

    // Display labels ALWAYS follow A, B, C, D by position — never original keys C, A, D, B
    const displayLabels = sanitized.options.map((_o, idx) => getOptionDisplayLabel(idx));
    expect(displayLabels).toEqual(["A", "B", "C", "D"]);

    // No answer leakage
    for (const opt of sanitized.options) {
      expect(opt).not.toHaveProperty("isCorrect");
    }
    expect(sanitized).not.toHaveProperty("explanation");
  });

  it("preserves original order when randomization is OFF (null/empty optionOrder)", () => {
    const sanitized = sanitizeSnapshotForStudent(SAMPLE_SINGLE_SNAPSHOT, 1, null);
    expect(sanitized.options.map((o) => o.optionKey)).toEqual(["A", "B", "C", "D"]);
    expect(sanitized.options.map((_o, idx) => getOptionDisplayLabel(idx))).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
  });

  it("grades SINGLE_CHOICE strictly by original optionKey, NOT displayed letter", () => {
    // Student saw "HTTPS" (original optionKey "C") in display position A.
    // Saving optionKey "C" MUST score full marks even though displayed label was "A".
    const correctGrade = gradeQuestionAnswer(SAMPLE_SINGLE_SNAPSHOT, "C", {
      allowNegativeMarking: false,
      allowPartialCredit: false,
    });
    expect(correctGrade.awardedMarks).toBe(2);

    // Picking original optionKey "A" ("FTP") MUST score 0 even if shown at position B.
    const wrongGrade = gradeQuestionAnswer(SAMPLE_SINGLE_SNAPSHOT, "A", {
      allowNegativeMarking: false,
      allowPartialCredit: false,
    });
    expect(wrongGrade.awardedMarks).toBe(0);
  });

  it("grades MULTIPLE_CHOICE strictly by original optionKeys regardless of display order", () => {
    const multiSnapshot: RawQuestionSnapshot = {
      questionId: "q-2",
      questionVersionId: "qv-2",
      versionNo: 1,
      type: "MULTIPLE_CHOICE",
      stem: "Select prime numbers",
      marks: 4,
      options: [
        { optionKey: "A", text: "4", isCorrect: false },
        { optionKey: "B", text: "2", isCorrect: true },
        { optionKey: "C", text: "9", isCorrect: false },
        { optionKey: "D", text: "5", isCorrect: true },
      ],
    };

    expect(
      gradeQuestionAnswer(multiSnapshot, ["D", "B"], {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).awardedMarks,
    ).toBe(4);

    expect(
      gradeQuestionAnswer(multiSnapshot, ["A", "C"], {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).awardedMarks,
    ).toBe(0);
  });
});
