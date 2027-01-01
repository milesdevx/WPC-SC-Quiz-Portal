import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { getInstructorCourseIds, instructorOwnsCourse } from "@/lib/question-validation";
import { dedupeQuestionIds, resolveQuestionVersionAssignments } from "@/lib/quiz-question-groups";
import {
  getQuizLockSingleSession,
  getQuizQuestionsPerPage,
  getQuizSuspiciousMonitoring,
  setQuizLockSingleSession,
  setQuizQuestionsPerPage,
  setQuizSuspiciousMonitoring,
} from "@/lib/quiz-review";
import { isQuizQuestionListLocked, updateQuizSchema } from "@/lib/quiz-workflow";
import { sanitizeRichText } from "@/lib/sanitize-html";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD", "SUPERADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid quiz ID.");

  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, title: true, departmentId: true } },
      assignments: { include: { section: { select: { id: true, code: true, name: true } } } },
      questions: {
        orderBy: { sortOrder: "asc" },
        include: {
          questionVersion: {
            include: { options: { orderBy: { sortOrder: "asc" } } },
          },
          question: { select: { id: true, type: true, difficulty: true } },
        },
      },
      approvals: {
        orderBy: { createdAt: "desc" },
        include: { reviewer: { select: { fullName: true, role: true } } },
      },
      accommodations: {
        include: { student: { select: { fullName: true, studentId: true } } },
      },
    },
  });

  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    const owns = await instructorOwnsCourse(auth.session.user.id, quiz.courseId);
    if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to view this quiz.");
  } else if (
    auth.session.user.role === "DEPT_HEAD" &&
    quiz.course.departmentId !== auth.session.user.departmentId
  ) {
    return apiError(403, "FORBIDDEN", "Not allowed to view quizzes outside your department.");
  }

  const [lockSingleSession, questionsPerPage, suspiciousMonitoringEnabled] = await Promise.all([
    getQuizLockSingleSession(db, quiz.id),
    getQuizQuestionsPerPage(db, quiz.id),
    getQuizSuspiciousMonitoring(db, quiz.id),
  ]);

  return NextResponse.json({
    item: {
      ...quiz,
      lockSingleSession,
      questionsPerPage,
      suspiciousMonitoringEnabled,
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR", "SUPERADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid quiz ID.");

  const existing = await db.quiz.findUnique({
    where: { id },
    select: {
      id: true,
      courseId: true,
      status: true,
      durationMinutes: true,
      maxAttempts: true,
      openAt: true,
      closeAt: true,
      accessCodeHash: true,
    },
  });
  if (!existing) return apiError(404, "NOT_FOUND", "Quiz not found.");

  const isSuperadmin = auth.session.user.role === "SUPERADMIN";
  const allowedCourseIds = isSuperadmin ? null : await getInstructorCourseIds(auth.session.user.id);
  if (allowedCourseIds && !allowedCourseIds.includes(existing.courseId)) {
    return apiError(403, "FORBIDDEN", "Not allowed to edit this quiz.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = updateQuizSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  // Lock question edits once quiz is submitted, approved, published, or closed.
  // Operational settings (duration, attempts, schedule, password, concurrent-session lock,
  // questions per page) remain editable without changing quiz status or requiring re-approval.
  if (parsed.data.questionIds !== undefined && isQuizQuestionListLocked(existing.status)) {
    return apiError(
      409,
      "CONFLICT",
      "Questions cannot be edited after the quiz has been submitted or published.",
    );
  }

  const nextOpenAt =
    parsed.data.openAt !== undefined ? new Date(parsed.data.openAt) : existing.openAt;
  const nextCloseAt =
    parsed.data.closeAt !== undefined ? new Date(parsed.data.closeAt) : existing.closeAt;

  if (Number.isNaN(nextOpenAt.getTime()) || Number.isNaN(nextCloseAt.getTime())) {
    return apiError(400, "VALIDATION_ERROR", "Provide valid opening and closing times.");
  }
  if (nextCloseAt.getTime() <= nextOpenAt.getTime()) {
    return apiError(400, "VALIDATION_ERROR", "Closing time must be after opening time.");
  }

  const [prevLockSingleSession, prevQuestionsPerPage, prevSuspiciousMonitoring] = await Promise.all(
    [
      getQuizLockSingleSession(db, id),
      getQuizQuestionsPerPage(db, id),
      getQuizSuspiciousMonitoring(db, id),
    ],
  );

  const nextAccessCodeHash =
    parsed.data.accessCode !== undefined
      ? parsed.data.accessCode
        ? await hashPassword(parsed.data.accessCode)
        : null
      : undefined;

  const updated = await db.$transaction(async (tx) => {
    if (parsed.data.questionIds !== undefined) {
      const uniqueIds = dedupeQuestionIds(parsed.data.questionIds);
      const existingQuizQuestions = await tx.quizQuestion.findMany({
        where: { quizId: id },
        select: { questionId: true, questionVersionId: true, marksOverride: true },
      });

      const authorizedQuestions =
        uniqueIds.length > 0
          ? await tx.question.findMany({
              where: {
                id: { in: uniqueIds },
                archivedAt: null,
                ...(allowedCourseIds ? { courseId: { in: allowedCourseIds } } : {}),
              },
              select: {
                id: true,
                versions: { orderBy: { versionNo: "desc" }, take: 1, select: { id: true } },
              },
            })
          : [];

      const assignments = resolveQuestionVersionAssignments({
        requestedQuestionIds: uniqueIds,
        existingQuizQuestions,
        authorizedQuestions: authorizedQuestions.map((q) => ({
          id: q.id,
          latestVersionId: q.versions[0]?.id ?? null,
        })),
      });

      // Only update QuizQuestion rows belonging to this quiz; never modify other quizzes.
      await tx.quizQuestion.deleteMany({ where: { quizId: id } });
      if (assignments.length > 0) {
        await tx.quizQuestion.createMany({
          data: assignments.map((row) => ({
            quizId: id,
            questionId: row.questionId,
            questionVersionId: row.questionVersionId,
            sortOrder: row.sortOrder,
            marksOverride: row.marksOverride,
          })),
        });
      }
    }

    return tx.quiz.update({
      where: { id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.titleAm !== undefined ? { titleAm: parsed.data.titleAm || null } : {}),
        ...(parsed.data.instructions !== undefined
          ? { instructions: sanitizeRichText(parsed.data.instructions) }
          : {}),
        ...(parsed.data.durationMinutes !== undefined
          ? { durationMinutes: parsed.data.durationMinutes }
          : {}),
        ...(parsed.data.maxAttempts !== undefined ? { maxAttempts: parsed.data.maxAttempts } : {}),
        ...(parsed.data.openAt !== undefined ? { openAt: nextOpenAt } : {}),
        ...(parsed.data.closeAt !== undefined ? { closeAt: nextCloseAt } : {}),
        ...(parsed.data.shuffleQuestions !== undefined
          ? { shuffleQuestions: parsed.data.shuffleQuestions }
          : {}),
        ...(parsed.data.shuffleOptions !== undefined
          ? { shuffleOptions: parsed.data.shuffleOptions }
          : {}),
        ...(nextAccessCodeHash !== undefined ? { accessCodeHash: nextAccessCodeHash } : {}),
      },
      select: {
        id: true,
        title: true,
        status: true,
        durationMinutes: true,
        maxAttempts: true,
        openAt: true,
        closeAt: true,
        accessCodeHash: true,
      },
    });
  });

  if (parsed.data.lockSingleSession !== undefined) {
    await setQuizLockSingleSession(db, id, parsed.data.lockSingleSession);
  }
  const savedQuestionsPerPage =
    parsed.data.questionsPerPage !== undefined
      ? await setQuizQuestionsPerPage(db, id, parsed.data.questionsPerPage)
      : prevQuestionsPerPage;
  const savedSuspiciousMonitoring =
    parsed.data.suspiciousMonitoringEnabled !== undefined
      ? await setQuizSuspiciousMonitoring(db, id, parsed.data.suspiciousMonitoringEnabled)
      : prevSuspiciousMonitoring;

  // Build structured audit diff without ever recording plaintext passwords or hashes
  const changes: Record<
    string,
    { previous: string | number | boolean; next: string | number | boolean }
  > = {};
  if (
    parsed.data.durationMinutes !== undefined &&
    parsed.data.durationMinutes !== existing.durationMinutes
  ) {
    changes.durationMinutes = {
      previous: existing.durationMinutes,
      next: parsed.data.durationMinutes,
    };
  }
  if (parsed.data.maxAttempts !== undefined && parsed.data.maxAttempts !== existing.maxAttempts) {
    changes.maxAttempts = { previous: existing.maxAttempts, next: parsed.data.maxAttempts };
  }
  if (parsed.data.openAt !== undefined && nextOpenAt.getTime() !== existing.openAt.getTime()) {
    changes.openAt = {
      previous: existing.openAt.toISOString(),
      next: nextOpenAt.toISOString(),
    };
  }
  if (parsed.data.closeAt !== undefined && nextCloseAt.getTime() !== existing.closeAt.getTime()) {
    changes.closeAt = {
      previous: existing.closeAt.toISOString(),
      next: nextCloseAt.toISOString(),
    };
  }
  if (nextAccessCodeHash !== undefined) {
    changes.password = {
      previous: existing.accessCodeHash ? "set" : "none",
      next: nextAccessCodeHash ? "set" : "removed",
    };
  }
  if (
    parsed.data.lockSingleSession !== undefined &&
    parsed.data.lockSingleSession !== prevLockSingleSession
  ) {
    changes.lockSingleSession = {
      previous: prevLockSingleSession,
      next: parsed.data.lockSingleSession,
    };
  }
  if (
    parsed.data.questionsPerPage !== undefined &&
    savedQuestionsPerPage !== prevQuestionsPerPage
  ) {
    changes.questionsPerPage = {
      previous: prevQuestionsPerPage,
      next: savedQuestionsPerPage,
    };
  }
  if (
    parsed.data.suspiciousMonitoringEnabled !== undefined &&
    savedSuspiciousMonitoring !== prevSuspiciousMonitoring
  ) {
    changes.suspiciousMonitoringEnabled = {
      previous: prevSuspiciousMonitoring,
      next: savedSuspiciousMonitoring,
    };
  }

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_UPDATED",
    entityType: "Quiz",
    entityId: id,
    metaJson: {
      statusPreserved: updated.status,
      changes,
    },
    request,
  });

  return NextResponse.json({
    item: {
      id: updated.id,
      title: updated.title,
      status: updated.status,
      durationMinutes: updated.durationMinutes,
      maxAttempts: updated.maxAttempts,
      openAt: updated.openAt,
      closeAt: updated.closeAt,
      hasAccessCode: Boolean(updated.accessCodeHash),
      lockSingleSession:
        parsed.data.lockSingleSession !== undefined
          ? parsed.data.lockSingleSession
          : prevLockSingleSession,
      questionsPerPage: savedQuestionsPerPage,
      suspiciousMonitoringEnabled: savedSuspiciousMonitoring,
    },
  });
}
