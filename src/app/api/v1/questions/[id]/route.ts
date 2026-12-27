import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { instructorOwnsCourse, updateQuestionSchema } from "@/lib/question-validation";
import { sanitizeRichText } from "@/lib/sanitize-html";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const question = await db.question.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, title: true, departmentId: true } },
      topic: { select: { id: true, name: true } },
      tags: { select: { tag: { select: { name: true } } } },
      versions: {
        orderBy: { versionNo: "desc" },
        include: { options: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });

  if (!question) return apiError(404, "NOT_FOUND", "Question not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    const owns = await instructorOwnsCourse(auth.session.user.id, question.courseId);
    if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to view this question.");
  } else if (question.course.departmentId !== auth.session.user.departmentId) {
    return apiError(403, "FORBIDDEN", "Not allowed to view questions outside your department.");
  }

  return NextResponse.json({ item: question });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const existing = await db.question.findUnique({
    where: { id },
    select: { id: true, courseId: true, currentVersionNo: true },
  });
  if (!existing) return apiError(404, "NOT_FOUND", "Question not found.");

  const owns = await instructorOwnsCourse(auth.session.user.id, existing.courseId);
  if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to edit this question.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = updateQuestionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const nextVersionNo = existing.currentVersionNo + 1;
  const cleanStem = sanitizeRichText(parsed.data.stem);
  const cleanExplanation = parsed.data.explanation
    ? sanitizeRichText(parsed.data.explanation)
    : null;

  await db.$transaction(async (tx) => {
    await tx.question.update({
      where: { id },
      data: {
        type: parsed.data.type,
        difficulty: parsed.data.difficulty,
        currentVersionNo: nextVersionNo,
      },
    });

    await tx.questionVersion.create({
      data: {
        questionId: id,
        versionNo: nextVersionNo,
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
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUESTION_VERSION_CREATED",
    entityType: "Question",
    entityId: id,
    metaJson: { versionNo: nextVersionNo },
    request,
  });

  return NextResponse.json({ id, versionNo: nextVersionNo });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const existing = await db.question.findUnique({
    where: { id },
    select: { id: true, courseId: true },
  });
  if (!existing) return apiError(404, "NOT_FOUND", "Question not found.");

  const owns = await instructorOwnsCourse(auth.session.user.id, existing.courseId);
  if (!owns) return apiError(403, "FORBIDDEN", "Not allowed to archive this question.");

  await db.question.update({ where: { id }, data: { archivedAt: new Date() } });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUESTION_ARCHIVED",
    entityType: "Question",
    entityId: id,
    request,
  });

  return NextResponse.json({ ok: true });
}
