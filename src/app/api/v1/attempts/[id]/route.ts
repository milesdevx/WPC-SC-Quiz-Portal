import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { type RawQuestionSnapshot, sanitizeSnapshotForStudent } from "@/lib/exam-engine";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError(400, "BAD_REQUEST", "Invalid attempt ID.");
  }

  const attempt = await db.attempt.findUnique({
    where: { id },
    include: {
      quiz: {
        select: {
          id: true,
          title: true,
          durationMinutes: true,
          closeAt: true,
          course: { select: { code: true, title: true } },
        },
      },
      questions: {
        orderBy: { displayOrder: "asc" },
        select: {
          questionId: true,
          displayOrder: true,
          snapshotJson: true,
          optionOrderJson: true,
        },
      },
      answers: {
        select: {
          questionId: true,
          answerJson: true,
          isFlagged: true,
          revision: true,
          savedAt: true,
        },
      },
    },
  });

  if (!attempt) return apiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.studentId !== auth.session.user.id) {
    return apiError(403, "FORBIDDEN", "You cannot access another student's attempt.");
  }

  // Strictly strip ALL correct answers, weights, match targets, answer keys, and explanations.
  const sanitizedQuestions = attempt.questions.map((aq) =>
    sanitizeSnapshotForStudent(
      aq.snapshotJson as unknown as RawQuestionSnapshot,
      aq.displayOrder,
      (aq.optionOrderJson as string[] | null) ?? null,
    ),
  );

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      extraMinutesAdded: attempt.extraMinutesAdded,
      quiz: attempt.quiz,
    },
    serverNow: new Date().toISOString(),
    questions: sanitizedQuestions,
    answers: attempt.answers,
  });
}
