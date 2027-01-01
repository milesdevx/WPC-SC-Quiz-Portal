import { z } from "zod";
import type { QuizStatus, Role } from "@/generated/prisma/client";

export const randomRuleSchema = z.object({
  topicId: z.string().uuid().optional().nullable(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional().nullable(),
  count: z.coerce.number().int().min(1).max(200),
});

export const createQuizSchema = z.object({
  courseId: z.string().uuid("Select a course"),
  title: z.string().trim().min(2, "Title is required").max(200),
  titleAm: z.string().trim().max(200).optional().or(z.literal("")),
  instructions: z.string().trim().max(5000).optional().or(z.literal("")),
  selectionMode: z.enum(["FIXED", "RANDOM"]).default("FIXED"),
  randomRules: z.array(randomRuleSchema).max(20).optional(),
  openAt: z.string().min(1, "Opening time is required"),
  closeAt: z.string().min(1, "Closing time is required"),
  durationMinutes: z.coerce.number().int().min(1).max(600),
  maxAttempts: z.coerce.number().int().min(1).max(10).default(1),
  questionsPerPage: z.coerce.number().int().min(1).max(10).default(1),
  passMarkPercent: z.coerce.number().min(0).max(100).default(50),
  accessCode: z.string().trim().min(4).max(32).nullable().optional().or(z.literal("")),
  shuffleQuestions: z.boolean().default(true),
  shuffleOptions: z.boolean().default(true),
  allowNegativeMarking: z.boolean().default(false),
  allowPartialCredit: z.boolean().default(false),
  lockSingleSession: z.boolean().optional(),
  suspiciousMonitoringEnabled: z.boolean().optional(),
  resultReleasePolicy: z.enum(["AFTER_SUBMISSION", "AFTER_CLOSE", "MANUAL"]).default("AFTER_CLOSE"),
  sectionIds: z.array(z.string().uuid()).min(1, "Assign at least one section"),
  questionIds: z.array(z.string().uuid()).default([]),
});

export const updateQuizSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(200).optional(),
  titleAm: z.string().trim().max(200).optional().or(z.literal("")),
  instructions: z.string().trim().max(5000).optional().or(z.literal("")),
  selectionMode: z.enum(["FIXED", "RANDOM"]).optional(),
  randomRules: z.array(randomRuleSchema).max(20).optional(),
  openAt: z.string().min(1, "Opening time is required").optional(),
  closeAt: z.string().min(1, "Closing time is required").optional(),
  durationMinutes: z.coerce.number().int().min(1).max(600).optional(),
  maxAttempts: z.coerce.number().int().min(1).max(10).optional(),
  questionsPerPage: z.coerce.number().int().min(1).max(10).optional(),
  passMarkPercent: z.coerce.number().min(0).max(100).optional(),
  accessCode: z.string().trim().min(4).max(32).nullable().optional().or(z.literal("")),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  allowNegativeMarking: z.boolean().optional(),
  allowPartialCredit: z.boolean().optional(),
  lockSingleSession: z.boolean().optional(),
  suspiciousMonitoringEnabled: z.boolean().optional(),
  resultReleasePolicy: z.enum(["AFTER_SUBMISSION", "AFTER_CLOSE", "MANUAL"]).optional(),
  sectionIds: z.array(z.string().uuid()).min(1, "Assign at least one section").optional(),
  questionIds: z.array(z.string().uuid()).optional(),
});

export const accommodationSchema = z.object({
  studentIdentifier: z.string().trim().min(1, "Enter student ID or email"),
  extraMinutes: z.coerce.number().int().min(0).max(300).default(0),
  extraTries: z.coerce.number().int().min(0).max(5).default(0),
  reason: z.string().trim().min(3, "Provide a reason").max(500),
});

/**
 * Only DRAFT and REJECTED quizzes permit modifying the question list.
 * Once SUBMITTED, APPROVED, PUBLISHED, or CLOSED, question versions are locked.
 */
export function isQuizQuestionListLocked(status: QuizStatus): boolean {
  return status !== "DRAFT" && status !== "REJECTED";
}

export function canTransitionQuiz(from: QuizStatus, to: QuizStatus, role: Role): boolean {
  if (to === "SUBMITTED") {
    return role === "INSTRUCTOR" && (from === "DRAFT" || from === "REJECTED");
  }
  if (to === "APPROVED" || to === "REJECTED") {
    return role === "DEPT_HEAD" && from === "SUBMITTED";
  }
  if (to === "PUBLISHED") {
    return (
      (role === "INSTRUCTOR" || role === "DEPT_HEAD") && (from === "APPROVED" || from === "CLOSED")
    );
  }
  if (to === "CLOSED") {
    return (role === "INSTRUCTOR" || role === "DEPT_HEAD") && from === "PUBLISHED";
  }
  return false;
}
