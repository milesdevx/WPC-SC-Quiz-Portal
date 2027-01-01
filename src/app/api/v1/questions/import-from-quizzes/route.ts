import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import {
  buildActiveQuizImportGroups,
  buildAuthorizedCourseWhere,
  canActorAccessCourse,
  dedupeImportSelections,
  parseImportedMap,
  qbImportedMapKey,
} from "@/lib/question-bank-import";
import { getInstructorCourseIds } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

const importRequestSchema = z.object({
  targetCourseId: z.string().uuid("Select a target course."),
  items: z
    .array(
      z.object({
        sourceQuizId: z.string().uuid(),
        sourceQuestionId: z.string().uuid(),
      }),
    )
    .min(1, "Select at least one question to import.")
    .max(200, "Import at most 200 questions at once."),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD", "ADMIN", "SUPERADMIN"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const targetCourseIdParam = searchParams.get("targetCourseId")?.trim() || null;
  if (targetCourseIdParam && !uuidSchema.safeParse(targetCourseIdParam).success) {
    return apiError(400, "BAD_REQUEST", "Invalid target course ID.");
  }

  const instructorCourseIds =
    auth.session.user.role === "INSTRUCTOR"
      ? await getInstructorCourseIds(auth.session.user.id)
      : [];

  if (targetCourseIdParam) {
    const targetCourse = await db.course.findUnique({
      where: { id: targetCourseIdParam },
      select: { id: true, campusId: true, divisionId: true, departmentId: true, archivedAt: true },
    });
    if (!targetCourse || targetCourse.archivedAt) {
      return apiError(404, "NOT_FOUND", "Target course not found.");
    }
    if (!canActorAccessCourse(auth.session.user, targetCourse, instructorCourseIds)) {
      return apiError(403, "FORBIDDEN", "You are not authorized for this target course.");
    }
  }

  const courseWhere = buildAuthorizedCourseWhere(auth.session.user, instructorCourseIds);

  const [quizzes, importedSetting] = await Promise.all([
    db.quiz.findMany({
      where: {
        status: "PUBLISHED",
        archivedAt: null,
        course: courseWhere,
        questions: { some: { question: { archivedAt: null } } },
      },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        title: true,
        status: true,
        courseId: true,
        course: {
          select: {
            id: true,
            code: true,
            title: true,
            divisionId: true,
            campusId: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
            program: { select: { name: true } },
          },
        },
        creator: { select: { fullName: true } },
        questions: {
          where: { question: { archivedAt: null } },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            questionId: true,
            sortOrder: true,
            marksOverride: true,
            question: {
              select: {
                id: true,
                type: true,
                courseId: true,
                topic: { select: { name: true } },
                tags: { select: { tag: { select: { name: true } } } },
              },
            },
            questionVersion: {
              select: {
                id: true,
                stem: true,
                marks: true,
                explanation: true,
                mediaId: true,
                options: {
                  orderBy: { sortOrder: "asc" },
                  select: { id: true, optionKey: true, text: true, isCorrect: true },
                },
              },
            },
          },
        },
      },
    }),
    targetCourseIdParam
      ? db.setting.findUnique({
          where: { key: qbImportedMapKey(targetCourseIdParam) },
          select: { valueJson: true },
        })
      : Promise.resolve(null),
  ]);

  // Verify mapped imported Question rows are still active (not deleted/archived).
  const importedMap = parseImportedMap(importedSetting?.valueJson);
  const mappedQuestionIds = Object.values(importedMap);
  const activeImportedSourceIds = new Set<string>();
  if (mappedQuestionIds.length > 0) {
    const existingRows = await db.question.findMany({
      where: { id: { in: mappedQuestionIds }, archivedAt: null },
      select: { id: true },
    });
    const activeIds = new Set(existingRows.map((r) => r.id));
    for (const [sourceId, copyId] of Object.entries(importedMap)) {
      if (activeIds.has(copyId)) {
        activeImportedSourceIds.add(sourceId);
      }
    }
  }

  const groups = buildActiveQuizImportGroups({
    quizzes,
    targetCourseId: targetCourseIdParam,
    activeImportedSourceIds,
  });

  return NextResponse.json({ groups });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD", "ADMIN", "SUPERADMIN"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = importRequestSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const { targetCourseId } = parsed.data;
  const uniqueItems = dedupeImportSelections(parsed.data.items);

  const instructorCourseIds =
    auth.session.user.role === "INSTRUCTOR"
      ? await getInstructorCourseIds(auth.session.user.id)
      : [];

  const targetCourse = await db.course.findUnique({
    where: { id: targetCourseId },
    select: { id: true, campusId: true, divisionId: true, departmentId: true, archivedAt: true },
  });
  if (!targetCourse || targetCourse.archivedAt) {
    return apiError(404, "NOT_FOUND", "Target course not found.");
  }
  if (!canActorAccessCourse(auth.session.user, targetCourse, instructorCourseIds)) {
    return apiError(403, "FORBIDDEN", "You are not authorized to import into this course.");
  }

  const courseWhere = buildAuthorizedCourseWhere(auth.session.user, instructorCourseIds);
  const sourceQuizIds = Array.from(new Set(uniqueItems.map((i) => i.sourceQuizId)));
  const sourceQuestionIds = uniqueItems.map((i) => i.sourceQuestionId);

  // Strictly load ONLY PUBLISHED, non-archived, authorized source quiz questions.
  const sourceRows = await db.quizQuestion.findMany({
    where: {
      quizId: { in: sourceQuizIds },
      questionId: { in: sourceQuestionIds },
      quiz: {
        status: "PUBLISHED",
        archivedAt: null,
        course: courseWhere,
      },
      question: {
        archivedAt: null,
      },
    },
    select: {
      quizId: true,
      questionId: true,
      marksOverride: true,
      question: {
        select: {
          id: true,
          courseId: true,
          type: true,
          difficulty: true,
          topic: { select: { name: true } },
          tags: { select: { tag: { select: { name: true } } } },
        },
      },
      questionVersion: {
        select: {
          stem: true,
          stemFormat: true,
          explanation: true,
          marks: true,
          negativeMarks: true,
          answerKeyJson: true,
          mediaId: true,
          options: {
            orderBy: { sortOrder: "asc" },
            select: {
              optionKey: true,
              text: true,
              isCorrect: true,
              weight: true,
              matchTarget: true,
              sortOrder: true,
            },
          },
        },
      },
    },
  });

  // Index by `${quizId}:${questionId}` so we strictly honor requested quiz-question pairs.
  const rowByPair = new Map(sourceRows.map((r) => [`${r.quizId}:${r.questionId}`, r]));

  const existingSetting = await db.setting.findUnique({
    where: { key: qbImportedMapKey(targetCourseId) },
    select: { valueJson: true },
  });
  const importedMap = parseImportedMap(existingSetting?.valueJson);
  const mappedCopyIds = Object.values(importedMap);
  const activeImportedSourceIds = new Set<string>();
  if (mappedCopyIds.length > 0) {
    const aliveCopies = await db.question.findMany({
      where: { id: { in: mappedCopyIds }, archivedAt: null },
      select: { id: true },
    });
    const aliveSet = new Set(aliveCopies.map((r) => r.id));
    for (const [sourceId, copyId] of Object.entries(importedMap)) {
      if (aliveSet.has(copyId)) {
        activeImportedSourceIds.add(sourceId);
      }
    }
  }

  const imported: Array<{ sourceQuestionId: string; newQuestionId: string }> = [];
  const skipped: Array<{ sourceQuestionId: string; reason: string }> = [];
  const toCreate: typeof sourceRows = [];

  for (const item of uniqueItems) {
    const sourceRow = rowByPair.get(`${item.sourceQuizId}:${item.sourceQuestionId}`);
    if (!sourceRow) {
      skipped.push({
        sourceQuestionId: item.sourceQuestionId,
        reason: "unauthorized_or_unpublished",
      });
      continue;
    }
    if (sourceRow.question.courseId === targetCourseId) {
      skipped.push({
        sourceQuestionId: item.sourceQuestionId,
        reason: "already_in_bank",
      });
      continue;
    }
    if (activeImportedSourceIds.has(item.sourceQuestionId)) {
      skipped.push({
        sourceQuestionId: item.sourceQuestionId,
        reason: "already_imported",
      });
      continue;
    }
    toCreate.push(sourceRow);
  }

  if (toCreate.length > 0) {
    await db.$transaction(
      async (tx) => {
        const nextMap: Record<string, string> = { ...importedMap };

        for (const row of toCreate) {
          let topicId: string | null = null;
          const topicName = row.question.topic?.name?.trim();
          if (topicName) {
            const topic = await tx.topic.upsert({
              where: { courseId_name: { courseId: targetCourseId, name: topicName } },
              update: {},
              create: { courseId: targetCourseId, name: topicName },
              select: { id: true },
            });
            topicId = topic.id;
          }

          // Create a completely independent Question Bank copy (never alters source quiz/question).
          const createdQuestion = await tx.question.create({
            data: {
              courseId: targetCourseId,
              topicId,
              authorId: auth.session.user.id,
              type: row.question.type,
              difficulty: row.question.difficulty,
              currentVersionNo: 1,
            },
            select: { id: true },
          });

          const effectiveMarks =
            row.marksOverride !== null ? row.marksOverride : row.questionVersion.marks;

          await tx.questionVersion.create({
            data: {
              questionId: createdQuestion.id,
              versionNo: 1,
              stem: row.questionVersion.stem,
              stemFormat: row.questionVersion.stemFormat,
              explanation: row.questionVersion.explanation,
              marks: effectiveMarks,
              negativeMarks: row.questionVersion.negativeMarks,
              mediaId: row.questionVersion.mediaId,
              ...(row.questionVersion.answerKeyJson !== null
                ? { answerKeyJson: row.questionVersion.answerKeyJson as Prisma.InputJsonValue }
                : {}),
              options: {
                create: row.questionVersion.options.map((opt) => ({
                  optionKey: opt.optionKey,
                  text: opt.text,
                  isCorrect: opt.isCorrect,
                  weight: opt.weight,
                  matchTarget: opt.matchTarget,
                  sortOrder: opt.sortOrder,
                })),
              },
            },
          });

          for (const tagLink of row.question.tags) {
            const tagName = tagLink.tag.name.trim().toLowerCase();
            if (!tagName) continue;
            const tag = await tx.tag.upsert({
              where: { name: tagName },
              update: {},
              create: { name: tagName },
              select: { id: true },
            });
            await tx.questionTag.create({
              data: { questionId: createdQuestion.id, tagId: tag.id },
            });
          }

          nextMap[row.questionId] = createdQuestion.id;
          imported.push({
            sourceQuestionId: row.questionId,
            newQuestionId: createdQuestion.id,
          });
        }

        await tx.setting.upsert({
          where: { key: qbImportedMapKey(targetCourseId) },
          update: {
            valueJson: nextMap as Prisma.InputJsonValue,
            description:
              "Maps source quiz question IDs to independently imported Question Bank copies for duplicate prevention.",
          },
          create: {
            key: qbImportedMapKey(targetCourseId),
            valueJson: nextMap as Prisma.InputJsonValue,
            description:
              "Maps source quiz question IDs to independently imported Question Bank copies for duplicate prevention.",
          },
        });
      },
      { timeout: 30_000 },
    );

    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "QUESTIONS_IMPORTED_FROM_QUIZZES",
      entityType: "Course",
      entityId: targetCourseId,
      metaJson: {
        importedCount: imported.length,
        skippedCount: skipped.length,
        sourceQuizIds,
      },
      request,
    });
  }

  return NextResponse.json(
    {
      importedCount: imported.length,
      skippedCount: skipped.length,
      imported,
      skipped,
    },
    { status: imported.length > 0 ? 201 : 200 },
  );
}
