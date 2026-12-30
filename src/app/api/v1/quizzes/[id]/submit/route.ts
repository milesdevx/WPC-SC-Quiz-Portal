import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { createNotificationsForUsers, getDeptHeadUserIdsForDepartment } from "@/lib/notifications";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { canTransitionQuiz } from "@/lib/quiz-workflow";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      courseId: true,
      status: true,
      selectionMode: true,
      randomRuleJson: true,
      course: { select: { code: true, departmentId: true } },
      _count: { select: { questions: true } },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  const owns = await instructorOwnsCourse(auth.session.user.id, quiz.courseId);
  if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to submit this quiz.");

  if (!canTransitionQuiz(quiz.status, "SUBMITTED", auth.session.user.role)) {
    return apiError(409, "CONFLICT", `Cannot submit a quiz in ${quiz.status} status.`);
  }

  if (quiz.selectionMode === "FIXED" && quiz._count.questions === 0) {
    return apiError(400, "VALIDATION_ERROR", "Add at least one question before submitting.");
  }

  const updated = await db.$transaction(async (tx) => {
    const q = await tx.quiz.update({
      where: { id },
      data: { status: "SUBMITTED" },
      select: { id: true, status: true },
    });
    await tx.quizApproval.create({
      data: { quizId: id, reviewerId: auth.session.user.id, decision: "SUBMITTED" },
    });
    return q;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_SUBMITTED",
    entityType: "Quiz",
    entityId: id,
    request,
  });

  const deptHeadIds = await getDeptHeadUserIdsForDepartment(quiz.course.departmentId);
  await createNotificationsForUsers({
    userIds: deptHeadIds,
    type: "QUIZ_APPROVAL_REQUESTED",
    title: `Approval requested: ${quiz.title}`,
    body: `${auth.session.user.fullName} submitted a quiz for ${quiz.course.code} awaiting your review.`,
    linkUrl: "/head/approvals",
  });

  return NextResponse.json({ item: updated });
}
