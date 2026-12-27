import { NextResponse } from "next/server";
import type { Difficulty, Prisma, QuestionType } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import {
  createQuestionSchema,
  getInstructorCourseIds,
  instructorOwnsCourse,
  QUESTION_TYPES,
} from "@/lib/question-validation";
import { sanitizeRichText } from "@/lib/sanitize-html";

export async function GET(request: Request) {
  // Per Section 3 matrix: only INSTRUCTOR (own courses) and DEPT_HEAD (view own dept).
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const courseId = searchParams.get("courseId") ?? "";
  const typeParam = searchParams.get("type") ?? "";
  const diffParam = searchParams.get("difficulty") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "20")));

  let scopeWhere: Prisma.QuestionWhereInput;
  if (auth.session.user.role === "INSTRUCTOR") {
    const ownedCourseIds = await getInstructorCourseIds(auth.session.user.id);
    if (ownedCourseIds.length === 0) {
      return NextResponse.json({ items: [], total: 0, page, pageSize });
    }
    if (courseId && !ownedCourseIds.includes(courseId)) {
      return apiError(403, "FORBIDDEN", "You can only view questions for courses you teach.");
    }
    scopeWhere = { courseId: courseId || { in: ownedCourseIds } };
  } else {
    if (!auth.session.user.departmentId) {
      return NextResponse.json({ items: [], total: 0, page, pageSize });
    }
    scopeWhere = {
      course: { departmentId: auth.session.user.departmentId },
      ...(courseId ? { courseId } : {}),
    };
  }

  const validDifficulties = ["EASY", "MEDIUM", "HARD"];
  const where: Prisma.QuestionWhereInput = {
    archivedAt: null,
    ...scopeWhere,
    ...(QUESTION_TYPES.includes(typeParam as (typeof QUESTION_TYPES)[number])
      ? { type: typeParam as QuestionType }
      : {}),
    ...(validDifficulties.includes(diffParam) ? { difficulty: diffParam as Difficulty } : {}),
    ...(q
      ? {
          versions: {
            some: {
              stem: { contains: q, mode: "insensitive" },
            },
          },
        }
      : {}),
  };

  const [questions, total] = await Promise.all([
    db.question.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        type: true,
        difficulty: true,
        currentVersionNo: true,
        updatedAt: true,
        course: { select: { id: true, code: true, title: true } },
        topic: { select: { id: true, name: true } },
        tags: { select: { tag: { select: { name: true } } } },
        versions: {
          orderBy: { versionNo: "desc" },
          take: 1,
          select: {
            id: true,
            versionNo: true,
            stem: true,
            marks: true,
            negativeMarks: true,
            explanation: true,
            mediaId: true,
            options: {
              orderBy: { sortOrder: "asc" },
              select: {
                optionKey: true,
                text: true,
                isCorrect: true,
                weight: true,
                matchTarget: true,
              },
            },
          },
        },
      },
    }),
    db.question.count({ where }),
  ]);

  return NextResponse.json({
    items: questions.map((question) => ({
      id: question.id,
      type: question.type,
      difficulty: question.difficulty,
      currentVersionNo: question.currentVersionNo,
      updatedAt: question.updatedAt,
      course: question.course,
      topic: question.topic,
      tags: question.tags.map((t) => t.tag.name),
      latestVersion: question.versions[0] ?? null,
    })),
    total,
    page,
    pageSize,
  });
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

  const parsed = createQuestionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const owns = await instructorOwnsCourse(auth.session.user.id, parsed.data.courseId);
  if (!owns) {
    return apiError(403, "FORBIDDEN", "You can only create questions for courses you teach.");
  }

  const cleanStem = sanitizeRichText(parsed.data.stem);
  const cleanExplanation = parsed.data.explanation
    ? sanitizeRichText(parsed.data.explanation)
    : null;

  const created = await db.$transaction(async (tx) => {
    let topicId: string | null = null;
    if (parsed.data.topicName?.trim()) {
      const topic = await tx.topic.upsert({
        where: {
          courseId_name: {
            courseId: parsed.data.courseId,
            name: parsed.data.topicName.trim(),
          },
        },
        update: {},
        create: {
          courseId: parsed.data.courseId,
          name: parsed.data.topicName.trim(),
        },
        select: { id: true },
      });
      topicId = topic.id;
    }

    const question = await tx.question.create({
      data: {
        courseId: parsed.data.courseId,
        topicId,
        authorId: auth.session.user.id,
        type: parsed.data.type,
        difficulty: parsed.data.difficulty,
        currentVersionNo: 1,
      },
      select: { id: true },
    });

    await tx.questionVersion.create({
      data: {
        questionId: question.id,
        versionNo: 1,
        stem: cleanStem,
        explanation: cleanExplanation,
        marks: parsed.data.marks,
        negativeMarks: parsed.data.negativeMarks,
        mediaId: parsed.data.mediaId ?? null,
        ...(parsed.data.answerKey !== undefined && parsed.data.answerKey !== null
          ? { answerKeyJson: parsed.data.answerKey as Prisma.InputJsonValue }
          : {}),
        options: {
          create: parsed.data.options.map((opt, idx) => ({
            optionKey: opt.optionKey,
            text: sanitizeRichText(opt.text),
            isCorrect: opt.isCorrect,
            weight: opt.weight,
            matchTarget: opt.matchTarget ? sanitizeRichText(opt.matchTarget) : null,
            sortOrder: idx,
          })),
        },
      },
    });

    for (const rawTag of parsed.data.tags) {
      const name = rawTag.trim().toLowerCase();
      if (!name) continue;
      const tag = await tx.tag.upsert({
        where: { name },
        update: {},
        create: { name },
        select: { id: true },
      });
      await tx.questionTag.create({
        data: { questionId: question.id, tagId: tag.id },
      });
    }

    return question;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUESTION_CREATED",
    entityType: "Question",
    entityId: created.id,
    metaJson: { courseId: parsed.data.courseId, type: parsed.data.type },
    request,
  });

  return NextResponse.json({ id: created.id }, { status: 201 });
}
