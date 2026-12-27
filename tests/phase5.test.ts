import { describe, expect, it } from "vitest";
import { canTransitionQuiz, isQuizQuestionListLocked } from "@/lib/quiz-workflow";

describe("Phase 5 quiz workflow state machine", () => {
  it("enforces DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED -> CLOSED transitions by role", () => {
    expect(canTransitionQuiz("DRAFT", "SUBMITTED", "INSTRUCTOR")).toBe(true);
    expect(canTransitionQuiz("DRAFT", "APPROVED", "INSTRUCTOR")).toBe(false);
    expect(canTransitionQuiz("SUBMITTED", "APPROVED", "DEPT_HEAD")).toBe(true);
    expect(canTransitionQuiz("SUBMITTED", "REJECTED", "DEPT_HEAD")).toBe(true);
    expect(canTransitionQuiz("SUBMITTED", "APPROVED", "INSTRUCTOR")).toBe(false);
    expect(canTransitionQuiz("REJECTED", "SUBMITTED", "INSTRUCTOR")).toBe(true);
    expect(canTransitionQuiz("APPROVED", "PUBLISHED", "INSTRUCTOR")).toBe(true);
    expect(canTransitionQuiz("APPROVED", "PUBLISHED", "DEPT_HEAD")).toBe(true);
    expect(canTransitionQuiz("DRAFT", "PUBLISHED", "INSTRUCTOR")).toBe(false);
    expect(canTransitionQuiz("PUBLISHED", "CLOSED", "INSTRUCTOR")).toBe(true);
    expect(canTransitionQuiz("PUBLISHED", "SUBMITTED", "INSTRUCTOR")).toBe(false);
    expect(canTransitionQuiz("DRAFT", "SUBMITTED", "STUDENT")).toBe(false);
  });

  it("locks question edits once submitted, approved, published, or closed", () => {
    expect(isQuizQuestionListLocked("DRAFT")).toBe(false);
    expect(isQuizQuestionListLocked("REJECTED")).toBe(false);
    expect(isQuizQuestionListLocked("SUBMITTED")).toBe(true);
    expect(isQuizQuestionListLocked("APPROVED")).toBe(true);
    expect(isQuizQuestionListLocked("PUBLISHED")).toBe(true);
    expect(isQuizQuestionListLocked("CLOSED")).toBe(true);
  });
});
