import { z } from "zod";
import { db } from "@/lib/db";

export const QUESTION_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "MATCHING",
  "ORDERING",
  "FILL_IN_BLANK",
  "NUMERIC",
  "SHORT_ANSWER",
  "ESSAY",
] as const;

export const questionOptionInputSchema = z.object({
  optionKey: z.string().trim().min(1).max(32),
  text: z.string().trim().min(1).max(1000),
  isCorrect: z.boolean().default(false),
  weight: z.coerce.number().min(0).max(100).default(0),
  matchTarget: z.string().trim().max(500).optional().or(z.literal("")),
});

export const createQuestionSchema = z.object({
  courseId: z.string().uuid("Select a course"),
  topicName: z.string().trim().max(140).optional().or(z.literal("")),
  type: z.enum(QUESTION_TYPES),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  stem: z.string().trim().min(2, "Question text is required").max(10000),
  explanation: z.string().trim().max(5000).optional().or(z.literal("")),
  marks: z.coerce.number().positive("Marks must be positive").max(1000).default(1),
  negativeMarks: z.coerce.number().min(0).max(1000).default(0),
  mediaId: z.string().uuid().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  options: z.array(questionOptionInputSchema).max(20).default([]),
  answerKey: z.record(z.string(), z.unknown()).optional().nullable(),
});

export const updateQuestionSchema = createQuestionSchema.omit({ courseId: true });

export async function instructorOwnsCourse(userId: string, courseId: string): Promise<boolean> {
  const found = await db.teachingAssignment.findFirst({
    where: {
      instructorId: userId,
      section: { courseId, archivedAt: null },
    },
    select: { id: true },
  });
  return found !== null;
}

export async function getInstructorCourseIds(userId: string): Promise<string[]> {
  const rows = await db.teachingAssignment.findMany({
    where: { instructorId: userId, section: { archivedAt: null } },
    select: { section: { select: { courseId: true } } },
  });
  return Array.from(new Set(rows.map((r) => r.section.courseId)));
}
