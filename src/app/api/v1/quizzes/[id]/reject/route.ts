import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDepartmentScoped } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { canTransitionQuiz } from "@/lib/quiz-workflow";

const uuidSchema = z.string().uuid();
const rejectSchema = z.object({
  comment: z.string().trim().min(3, "Provide a rejection comment").max(1000),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Rejection comment is required.");
  }
  const parsed = rejectSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const quiz = await db.quiz.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      creatorId: true,
      status: true,
      course: { select: { code: true, departmentId: true, divisionId: true } },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (
    !canAccessDepartmentScoped(auth.session.user, quiz.course.departmentId, quiz.course.divisionId)
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You can only reject quizzes in your own program and department.",
    );
  }

  if (!canTransitionQuiz(quiz.status, "REJECTED", auth.session.user.role)) {
    return apiError(409, "CONFLICT", `Cannot reject a quiz in ${quiz.status} status.`);
  }

  const updated = await db.$transaction(async (tx) => {
    const q = await tx.quiz.update({
      where: { id },
      data: { status: "REJECTED" },
      select: { id: true, status: true },
    });
    await tx.quizApproval.create({
      data: {
        quizId: id,
        reviewerId: auth.session.user.id,
        decision: "REJECTED",
        comment: parsed.data.comment,
      },
    });
    return q;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_REJECTED",
    entityType: "Quiz",
    entityId: id,
    metaJson: { comment: parsed.data.comment },
    request,
  });

  await createNotification({
    userId: quiz.creatorId,
    type: "QUIZ_REJECTED",
    title: `Quiz rejected: ${quiz.title}`,
    body: `${quiz.course.code} — ${auth.session.user.fullName} requested changes: ${parsed.data.comment}`,
    linkUrl: `/teach/quizzes/${quiz.id}/preview`,
  });

  return NextResponse.json({ item: updated });
}
