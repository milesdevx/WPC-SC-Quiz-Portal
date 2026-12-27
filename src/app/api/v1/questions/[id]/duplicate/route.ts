import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const source = await db.question.findUnique({
    where: { id },
    include: {
      tags: true,
      versions: {
        orderBy: { versionNo: "desc" },
        take: 1,
        include: { options: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });

  if (!source?.versions[0]) {
    return apiError(404, "NOT_FOUND", "Question not found.");
  }

  const owns = await instructorOwnsCourse(auth.session.user.id, source.courseId);
  if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to duplicate this question.");

  const latest = source.versions[0];
  const copy = await db.$transaction(async (tx) => {
    const created = await tx.question.create({
      data: {
        courseId: source.courseId,
        topicId: source.topicId,
        authorId: auth.session.user.id,
        type: source.type,
        difficulty: source.difficulty,
        currentVersionNo: 1,
      },
      select: { id: true },
    });

    await tx.questionVersion.create({
      data: {
        questionId: created.id,
        versionNo: 1,
        stem: `${latest.stem} (Copy)`,
        explanation: latest.explanation,
        marks: latest.marks,
        negativeMarks: latest.negativeMarks,
        mediaId: latest.mediaId,
        ...(latest.answerKeyJson !== null
          ? { answerKeyJson: latest.answerKeyJson as Prisma.InputJsonValue }
          : {}),
        options: {
          create: latest.options.map((opt) => ({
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

    if (source.tags.length > 0) {
      await tx.questionTag.createMany({
        data: source.tags.map((t) => ({ questionId: created.id, tagId: t.tagId })),
      });
    }

    return created;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUESTION_DUPLICATED",
    entityType: "Question",
    entityId: copy.id,
    metaJson: { sourceQuestionId: source.id },
    request,
  });

  return NextResponse.json({ id: copy.id }, { status: 201 });
}
