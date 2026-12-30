import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { createNotificationsForUsers } from "@/lib/notifications";
import { instructorOwnsCourse } from "@/lib/question-validation";
import { canTransitionQuiz } from "@/lib/quiz-workflow";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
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
      course: { select: { code: true, departmentId: true } },
      assignments: { select: { sectionId: true } },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
      return apiError(403, "FORBIDDEN", "Not allowed to publish this quiz.");
    }
  } else if (quiz.course.departmentId !== auth.session.user.departmentId) {
    return apiError(403, "FORBIDDEN", "Not allowed to publish outside your department.");
  }

  if (!canTransitionQuiz(quiz.status, "PUBLISHED", auth.session.user.role)) {
    return apiError(409, "CONFLICT", `Cannot publish a quiz in ${quiz.status} status.`);
  }

  const updated = await db.$transaction(async (tx) => {
    const q = await tx.quiz.update({
      where: { id },
      data: { status: "PUBLISHED" },
      select: { id: true, status: true },
    });
    await tx.quizApproval.create({
      data: { quizId: id, reviewerId: auth.session.user.id, decision: "PUBLISHED" },
    });
    return q;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_PUBLISHED",
    entityType: "Quiz",
    entityId: id,
    request,
  });

  const sectionIds = quiz.assignments.map((a) => a.sectionId);
  if (sectionIds.length > 0) {
    const enrollments = await db.enrollment.findMany({
      where: { sectionId: { in: sectionIds } },
      select: { studentId: true },
    });
    await createNotificationsForUsers({
      userIds: enrollments.map((e) => e.studentId),
      type: "QUIZ_PUBLISHED",
      title: `New quiz published: ${quiz.title}`,
      body: `${quiz.course.code} — A new quiz is now scheduled and available for your section.`,
      linkUrl: `/student/quizzes/${quiz.id}`,
    });
  }

  return NextResponse.json({ item: updated });
}
