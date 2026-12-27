import { describe, expect, it } from "vitest";
import { computeSummaryStats, gradeQuestionAnswer } from "@/lib/grading-engine";

describe("Phase 7 auto-grading and summary stats", () => {
  it("grades SINGLE_CHOICE and TRUE_FALSE correctly", () => {
    const q = {
      questionId: "q1",
      questionVersionId: "qv1",
      versionNo: 1,
      type: "SINGLE_CHOICE",
      stem: "2+2?",
      marks: 4,
      options: [
        { optionKey: "A", text: "3", isCorrect: false },
        { optionKey: "B", text: "4", isCorrect: true },
      ],
    };
    expect(
      gradeQuestionAnswer(q, "B", { allowNegativeMarking: false, allowPartialCredit: false })
        .awardedMarks,
    ).toBe(4);
    expect(
      gradeQuestionAnswer(q, "A", { allowNegativeMarking: false, allowPartialCredit: false })
        .awardedMarks,
    ).toBe(0);
  });

  it("supports partial credit on MULTIPLE_CHOICE and MATCHING", () => {
    const mc = {
      questionId: "q2",
      questionVersionId: "qv2",
      versionNo: 1,
      type: "MULTIPLE_CHOICE",
      stem: "Pick A and B",
      marks: 4,
      options: [
        { optionKey: "A", text: "A", isCorrect: true },
        { optionKey: "B", text: "B", isCorrect: true },
        { optionKey: "C", text: "C", isCorrect: false },
      ],
    };
    expect(
      gradeQuestionAnswer(mc, ["A"], { allowNegativeMarking: false, allowPartialCredit: true })
        .awardedMarks,
    ).toBe(2);
    expect(
      gradeQuestionAnswer(mc, ["A", "B"], { allowNegativeMarking: false, allowPartialCredit: true })
        .awardedMarks,
    ).toBe(4);

    const matching = {
      questionId: "q3",
      questionVersionId: "qv3",
      versionNo: 1,
      type: "MATCHING",
      stem: "Match",
      marks: 4,
      options: [
        { optionKey: "A", text: "HTTP", matchTarget: "80" },
        { optionKey: "B", text: "HTTPS", matchTarget: "443" },
      ],
    };
    expect(
      gradeQuestionAnswer(
        matching,
        { A: "80", B: "22" },
        { allowNegativeMarking: false, allowPartialCredit: true },
      ).awardedMarks,
    ).toBe(2);
  });

  it("grades ORDERING, NUMERIC, and FILL_IN_BLANK and flags ESSAY/SHORT_ANSWER manual", () => {
    const ordering = {
      questionId: "o1",
      questionVersionId: "ov1",
      versionNo: 1,
      type: "ORDERING",
      stem: "Order",
      marks: 3,
      options: [
        { optionKey: "1", text: "First" },
        { optionKey: "2", text: "Second" },
      ],
    };
    expect(
      gradeQuestionAnswer(ordering, ["1", "2"], {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).awardedMarks,
    ).toBe(3);

    const numeric = {
      questionId: "n1",
      questionVersionId: "nv1",
      versionNo: 1,
      type: "NUMERIC",
      stem: "Pi?",
      marks: 2,
      answerKeyJson: { value: 3.14, tolerance: 0.01 },
      options: [],
    };
    expect(
      gradeQuestionAnswer(numeric, Math.PI, {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).awardedMarks,
    ).toBe(2);

    const blank = {
      questionId: "f1",
      questionVersionId: "fv1",
      versionNo: 1,
      type: "FILL_IN_BLANK",
      stem: "Capital of Ethiopia?",
      marks: 1,
      answerKeyJson: { accepted: ["Addis Ababa"] },
      options: [],
    };
    expect(
      gradeQuestionAnswer(blank, "addis ababa", {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).awardedMarks,
    ).toBe(1);

    const essay = {
      questionId: "e1",
      questionVersionId: "ev1",
      versionNo: 1,
      type: "ESSAY",
      stem: "Explain TCP",
      marks: 10,
      options: [],
    };
    expect(
      gradeQuestionAnswer(essay, "TCP is reliable.", {
        allowNegativeMarking: false,
        allowPartialCredit: false,
      }).needsManual,
    ).toBe(true);
  });

  it("computes summary stats accurately", () => {
    const stats = computeSummaryStats([40, 60, 80, 100], 3);
    expect(stats.count).toBe(4);
    expect(stats.average).toBe(70);
    expect(stats.highest).toBe(100);
    expect(stats.lowest).toBe(40);
    expect(stats.passRate).toBe(75);
  });
});
