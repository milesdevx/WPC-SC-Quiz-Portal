import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { getInstructorCourseIds, instructorOwnsCourse } from "@/lib/question-validation";
import { setQuizLockSingleSession } from "@/lib/quiz-review";
import { createQuizSchema } from "@/lib/quiz-workflow";
import { sanitizeRichText } from "@/lib/sanitize-html";

export async function GET(request: Request) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") ?? "";

  let scope: Prisma.QuizWhereInput;
  if (auth.session.user.role === "INSTRUCTOR") {
    const owned = await getInstructorCourseIds(auth.session.user.id);
    if (owned.length === 0) return NextResponse.json({ items: [] });
    scope = { courseId: { in: owned } };
  } else {
    if (!auth.session.user.departmentId) return NextResponse.json({ items: [] });
    scope = { course: { departmentId: auth.session.user.departmentId } };
  }

  const validStatuses = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "PUBLISHED", "CLOSED"];
  const items = await db.quiz.findMany({
    where: {
      archivedAt: null,
      ...scope,
      ...(validStatuses.includes(status) ? { status: status as Prisma.EnumQuizStatusFilter } : {}),
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      selectionMode: true,
      openAt: true,
      closeAt: true,
      durationMinutes: true,
      maxAttempts: true,
      passMarkPercent: true,
      course: { select: { id: true, code: true, title: true } },
      _count: { select: { questions: true, assignments: true, attempts: true } },
    },
  });

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = createQuizSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const owns = await instructorOwnsCourse(auth.session.user.id, parsed.data.courseId);
  if (!owns) {
    return apiError(403, "FORBIDDEN", "You can only create quizzes for courses you teach.");
  }

  const openAt = new Date(parsed.data.openAt);
  const closeAt = new Date(parsed.data.closeAt);
  if (Number.isNaN(openAt.getTime()) || Number.isNaN(closeAt.getTime()) || closeAt <= openAt) {
    return apiError(400, "VALIDATION_ERROR", "Closing time must be after opening time.");
  }

  const accessCodeHash = parsed.data.accessCode ? await hashPassword(parsed.data.accessCode) : null;

  const fixedQuestions =
    parsed.data.selectionMode === "FIXED" && parsed.data.questionIds.length > 0
      ? await db.question.findMany({
          where: {
            id: { in: parsed.data.questionIds },
            courseId: parsed.data.courseId,
            archivedAt: null,
          },
          select: {
            id: true,
            versions: {
              orderBy: { versionNo: "desc" },
              take: 1,
              select: { id: true },
            },
          },
        })
      : [];

  const quiz = await db.$transaction(async (tx) => {
    const created = await tx.quiz.create({
      data: {
        courseId: parsed.data.courseId,
        creatorId: auth.session.user.id,
        title: parsed.data.title,
        titleAm: parsed.data.titleAm || null,
        instructions: parsed.data.instructions ? sanitizeRichText(parsed.data.instructions) : null,
        status: "DRAFT",
        selectionMode: parsed.data.selectionMode,
        ...(parsed.data.randomRules
          ? { randomRuleJson: parsed.data.randomRules as Prisma.InputJsonValue }
          : {}),
        openAt,
        closeAt,
        durationMinutes: parsed.data.durationMinutes,
        maxAttempts: parsed.data.maxAttempts,
        passMarkPercent: parsed.data.passMarkPercent,
        accessCodeHash,
        shuffleQuestions: parsed.data.shuffleQuestions,
        shuffleOptions: parsed.data.shuffleOptions,
        allowNegativeMarking: parsed.data.allowNegativeMarking,
        allowPartialCredit: parsed.data.allowPartialCredit,
        resultReleasePolicy: parsed.data.resultReleasePolicy,
        assignments: {
          create: parsed.data.sectionIds.map((sectionId) => ({ sectionId })),
        },
        questions: {
          create: fixedQuestions
            .filter((q) => q.versions[0])
            .map((q, idx) => ({
              questionId: q.id,
              questionVersionId: q.versions[0]?.id ?? "",
              sortOrder: idx,
            })),
        },
      },
      select: { id: true, title: true, status: true },
    });
    return created;
  });

  if (parsed.data.lockSingleSession !== undefined) {
    await setQuizLockSingleSession(db, quiz.id, parsed.data.lockSingleSession);
  }

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUIZ_CREATED",
    entityType: "Quiz",
    entityId: quiz.id,
    metaJson: { courseId: parsed.data.courseId, selectionMode: parsed.data.selectionMode },
    request,
  });

  return NextResponse.json({ item: quiz }, { status: 201 });
}
