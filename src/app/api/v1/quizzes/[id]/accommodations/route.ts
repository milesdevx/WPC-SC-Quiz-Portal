import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { accommodationSchema } from "@/lib/quiz-workflow";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, courseId: true },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
    return apiError(403, "FORBIDDEN", "Not allowed to manage accommodations for this quiz.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = accommodationSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const id = parsed.data.studentIdentifier.trim();
  const student = await db.user.findFirst({
    where: {
      role: "STUDENT",
      archivedAt: null,
      OR: [{ studentId: { equals: id, mode: "insensitive" } }, { email: id.toLowerCase() }],
    },
    select: { id: true, fullName: true, studentId: true },
  });
  if (!student) return apiError(404, "NOT_FOUND", "Student account not found.");

  const item = await db.quizAccommodation.upsert({
    where: { quizId_studentId: { quizId, studentId: student.id } },
    update: {
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
      grantedById: auth.session.user.id,
    },
    create: {
      quizId,
      studentId: student.id,
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
      grantedById: auth.session.user.id,
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_ACCOMMODATION_GRANTED",
    entityType: "Quiz",
    entityId: quizId,
    metaJson: {
      studentId: student.id,
      extraMinutes: parsed.data.extraMinutes,
      extraTries: parsed.data.extraTries,
      reason: parsed.data.reason,
    },
    request,
  });

  return NextResponse.json({ item, student }, { status: 201 });
}
