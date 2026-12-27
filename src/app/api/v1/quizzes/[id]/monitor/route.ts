import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { departmentId: true } },
      assignments: { select: { sectionId: true } },
      attempts: {
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          studentId: true,
          attemptNumber: true,
          status: true,
          startedAt: true,
          deadlineAt: true,
          submittedAt: true,
          extraMinutesAdded: true,
          lastActivityAt: true,
          student: { select: { fullName: true, studentId: true } },
          _count: { select: { answers: true, events: true } },
        },
      },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
      return apiError(403, "FORBIDDEN", "Not allowed.");
    }
  } else if (quiz.course.departmentId !== auth.session.user.departmentId) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  const enrolledCount = await db.enrollment.count({
    where: { sectionId: { in: quiz.assignments.map((a) => a.sectionId) } },
  });

  const startedStudentIds = new Set(quiz.attempts.map((a) => a.studentId));
  const inProgressCount = quiz.attempts.filter((a) => a.status === "IN_PROGRESS").length;
  const submittedCount = quiz.attempts.filter((a) => a.status !== "IN_PROGRESS").length;

  return NextResponse.json({
    quizId: quiz.id,
    title: quiz.title,
    enrolledCount,
    notStartedCount: Math.max(0, enrolledCount - startedStudentIds.size),
    inProgressCount,
    submittedCount,
    attempts: quiz.attempts,
    serverNow: new Date().toISOString(),
  });
}
