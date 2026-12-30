import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDepartmentScoped } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { canTransitionQuiz } from "@/lib/quiz-workflow";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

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
      "You can only approve quizzes in your own program and department.",
    );
  }

  if (!canTransitionQuiz(quiz.status, "APPROVED", auth.session.user.role)) {
    return apiError(409, "CONFLICT", `Cannot approve a quiz in ${quiz.status} status.`);
  }

  let comment: string | null = null;
  try {
    const body = (await request.json()) as { comment?: string };
    comment = body.comment?.trim() || null;
  } catch {
    // optional body
  }

  const updated = await db.$transaction(async (tx) => {
    const q = await tx.quiz.update({
      where: { id },
      data: { status: "APPROVED" },
      select: { id: true, status: true },
    });
    await tx.quizApproval.create({
      data: { quizId: id, reviewerId: auth.session.user.id, decision: "APPROVED", comment },
    });
    return q;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_APPROVED",
    entityType: "Quiz",
    entityId: id,
    metaJson: { comment },
    request,
  });

  await createNotification({
    userId: quiz.creatorId,
    type: "QUIZ_APPROVED",
    title: `Quiz approved: ${quiz.title}`,
    body: comment
      ? `${quiz.course.code} — Approved by ${auth.session.user.fullName}: ${comment}`
      : `${quiz.course.code} — Approved by ${auth.session.user.fullName}. Ready to publish.`,
    linkUrl: `/teach/quizzes/${quiz.id}/preview`,
  });

  return NextResponse.json({ item: updated });
}
