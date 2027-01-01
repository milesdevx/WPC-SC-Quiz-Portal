import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: {
        select: { code: true, title: true, departmentId: true, divisionId: true, campusId: true },
      },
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
          events: {
            orderBy: { occurredAt: "desc" },
            take: 50,
            select: { id: true, eventType: true, occurredAt: true, metadataJson: true },
          },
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
  } else if (
    !canAccessAcademicScope(auth.session.user, {
      campusId: quiz.course.campusId,
      divisionId: quiz.course.divisionId,
      departmentId: quiz.course.departmentId,
    })
  ) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  const enrolledCount = await db.enrollment.count({
    where: { sectionId: { in: quiz.assignments.map((a) => a.sectionId) } },
  });

  const switchCounts =
    quiz.attempts.length > 0
      ? await db.attemptEvent.groupBy({
          by: ["attemptId"],
          where: {
            attemptId: { in: quiz.attempts.map((a) => a.id) },
            eventType: { in: ["TAB_SWITCH", "WINDOW_BLUR"] },
          },
          _count: { _all: true },
        })
      : [];
  const switchMap = new Map(switchCounts.map((s) => [s.attemptId, s._count._all]));

  const startedStudentIds = new Set(quiz.attempts.map((a) => a.studentId));
  const inProgressCount = quiz.attempts.filter((a) => a.status === "IN_PROGRESS").length;
  const submittedCount = quiz.attempts.filter((a) => a.status !== "IN_PROGRESS").length;

  return NextResponse.json({
    quizId: quiz.id,
    title: quiz.title,
    courseCode: quiz.course.code,
    courseTitle: quiz.course.title,
    enrolledCount,
    notStartedCount: Math.max(0, enrolledCount - startedStudentIds.size),
    inProgressCount,
    submittedCount,
    attempts: quiz.attempts.map((a) => ({
      ...a,
      tabSwitchCount: switchMap.get(a.id) ?? 0,
    })),
    serverNow: new Date().toISOString(),
  });
}
