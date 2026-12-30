import { NextResponse } from "next/server";
import { z } from "zod";
import { AttemptEventType, AttemptStatus, type Prisma } from "@/generated/prisma/client";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { extractRequestMeta } from "@/lib/auth/audit";
import { verifyPassword } from "@/lib/auth/password";
import { checkRateLimit, resetRateLimitKey } from "@/lib/auth/rate-limit";
import { generateOpaqueToken, hashToken } from "@/lib/auth/session";
import { db } from "@/lib/db";
import {
  ACCESS_CODE_MAX_ATTEMPTS,
  ACCESS_CODE_WINDOW_MS,
  computeAttemptDeadline,
  type RawQuestionSnapshot,
  shuffleArray,
} from "@/lib/exam-engine";
import { getQuizLockSingleSession } from "@/lib/quiz-review";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["STUDENT"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid quiz ID.");
  }

  let accessCode = "";
  try {
    const body = (await request.json()) as { accessCode?: string };
    accessCode = body.accessCode?.trim() ?? "";
  } catch {
    // optional body when no access code is required
  }

  const studentId = auth.session.user.id;
  const quiz = await db.quiz.findUnique({
    where: { id: quizId, archivedAt: null },
    include: {
      assignments: { select: { sectionId: true } },
      accommodations: { where: { studentId }, take: 1 },
      questions: {
        orderBy: { sortOrder: "asc" },
        include: {
          question: { select: { id: true, type: true } },
          questionVersion: {
            include: { options: { orderBy: { sortOrder: "asc" } } },
          },
        },
      },
    },
  });

  if (quiz?.status !== "PUBLISHED") {
    return apiError(404, "NOT_FOUND", "Quiz is not available.");
  }

  // Verify student is enrolled in at least one assigned section
  const sectionIds = quiz.assignments.map((a) => a.sectionId);
  const enrollment = await db.enrollment.findFirst({
    where: { studentId, sectionId: { in: sectionIds } },
    select: { id: true },
  });
  if (!enrollment) {
    return apiError(403, "FORBIDDEN", "You are not enrolled in a section assigned to this quiz.");
  }

  const now = new Date();
  if (now.getTime() < quiz.openAt.getTime()) {
    return apiError(403, "FORBIDDEN", "This quiz has not opened yet.");
  }
  if (now.getTime() > quiz.closeAt.getTime()) {
    return apiError(403, "FORBIDDEN", "This quiz is closed.");
  }

  // Resume existing IN_PROGRESS attempt (handles refresh, power cut, or second login takeover)
  const existingActive = await db.attempt.findFirst({
    where: { quizId, studentId, status: AttemptStatus.IN_PROGRESS },
    select: { id: true, activeSessionToken: true },
  });

  const { ipAddress, userAgent } = extractRequestMeta(request);
  const sessionTokenHash = hashToken(generateOpaqueToken(24));

  if (existingActive) {
    const lockSingleSession = await getQuizLockSingleSession(db, quizId);
    if (lockSingleSession && existingActive.activeSessionToken) {
      return apiError(
        409,
        "CONFLICT",
        "This quiz attempt is already open on another device or browser. Ask your instructor to unlock your session in Live Monitor.",
      );
    }

    // Resume (unlocked by instructor or takeover allowed) and record SESSION_TAKEOVER
    await db.$transaction([
      db.attempt.update({
        where: { id: existingActive.id },
        data: {
          activeSessionToken: sessionTokenHash,
          lastActivityAt: now,
          ipAddress,
          userAgent,
        },
      }),
      db.attemptEvent.create({
        data: {
          attemptId: existingActive.id,
          eventType: AttemptEventType.SESSION_TAKEOVER,
          metadataJson: { reason: "resumed_or_taken_over" },
        },
      }),
    ]);

    return NextResponse.json({
      attemptId: existingActive.id,
      resumed: true,
      sessionTakeoverToken: sessionTokenHash,
    });
  }

  // Rate-limit access code guessing per (quizId, studentId)
  if (quiz.accessCodeHash) {
    const codeKey = `access_code:${quizId}:${studentId}`;
    const limit = checkRateLimit(codeKey, ACCESS_CODE_MAX_ATTEMPTS, ACCESS_CODE_WINDOW_MS);
    if (!limit.allowed) {
      return apiError(
        429,
        "RATE_LIMITED",
        `Too many access code attempts. Try again in ${limit.retryAfterSeconds}s.`,
      );
    }
    const ok = accessCode.length > 0 && (await verifyPassword(quiz.accessCodeHash, accessCode));
    if (!ok) {
      return apiError(403, "FORBIDDEN", "Invalid access code.");
    }
    resetRateLimitKey(codeKey);
  }

  const accomm = quiz.accommodations[0];
  const maxAllowed = quiz.maxAttempts + (accomm?.extraTries ?? 0);
  const [priorCount, lastAttempt] = await Promise.all([
    db.attempt.count({ where: { quizId, studentId } }),
    db.attempt.findFirst({
      where: { quizId, studentId },
      orderBy: { attemptNumber: "desc" },
      select: { attemptNumber: true },
    }),
  ]);
  if (priorCount >= maxAllowed) {
    return apiError(403, "FORBIDDEN", "You have reached the maximum number of attempts.");
  }
  const nextAttemptNumber = (lastAttempt?.attemptNumber ?? 0) + 1;

  const extraMinutes = accomm?.extraMinutes ?? 0;
  const deadlineAt = computeAttemptDeadline(now, quiz.durationMinutes, extraMinutes, quiz.closeAt);

  // Build question snapshot list (fixed or random draw)
  let selectedEntries = quiz.questions.map((qq) => ({
    questionId: qq.questionId,
    questionVersionId: qq.questionVersionId,
    marks: Number(qq.marksOverride ?? qq.questionVersion.marks),
    snapshot: {
      questionId: qq.questionId,
      questionVersionId: qq.questionVersionId,
      versionNo: qq.questionVersion.versionNo,
      type: qq.question.type,
      stem: qq.questionVersion.stem,
      marks: Number(qq.marksOverride ?? qq.questionVersion.marks),
      mediaId: qq.questionVersion.mediaId,
      explanation: qq.questionVersion.explanation,
      answerKeyJson: qq.questionVersion.answerKeyJson,
      options: qq.questionVersion.options.map((o) => ({
        optionKey: o.optionKey,
        text: o.text,
        isCorrect: o.isCorrect,
        weight: Number(o.weight),
        matchTarget: o.matchTarget,
      })),
    } satisfies RawQuestionSnapshot,
  }));

  if (quiz.selectionMode === "RANDOM") {
    const pool = await db.question.findMany({
      where: { courseId: quiz.courseId, archivedAt: null },
      include: {
        versions: {
          orderBy: { versionNo: "desc" },
          take: 1,
          include: { options: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    const rules = (quiz.randomRuleJson as Array<{ count?: number }> | null) ?? [{ count: 5 }];
    const desired = Math.max(
      1,
      rules.reduce((sum, r) => sum + (r.count ?? 0), 0),
    );
    selectedEntries = shuffleArray(pool)
      .slice(0, desired)
      .filter((q) => q.versions[0])
      .map((q) => {
        const v = q.versions[0];
        return {
          questionId: q.id,
          questionVersionId: v?.id ?? "",
          marks: Number(v?.marks ?? 1),
          snapshot: {
            questionId: q.id,
            questionVersionId: v?.id ?? "",
            versionNo: v?.versionNo ?? 1,
            type: q.type,
            stem: v?.stem ?? "",
            marks: Number(v?.marks ?? 1),
            mediaId: v?.mediaId ?? null,
            explanation: v?.explanation ?? null,
            answerKeyJson: v?.answerKeyJson ?? null,
            options: (v?.options ?? []).map((o) => ({
              optionKey: o.optionKey,
              text: o.text,
              isCorrect: o.isCorrect,
              weight: Number(o.weight),
              matchTarget: o.matchTarget,
            })),
          } satisfies RawQuestionSnapshot,
        };
      });
  }

  if (quiz.shuffleQuestions) {
    selectedEntries = shuffleArray(selectedEntries);
  }

  try {
    const created = await db.attempt.create({
      data: {
        quizId,
        studentId,
        attemptNumber: nextAttemptNumber,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: now,
        deadlineAt,
        extraMinutesAdded: extraMinutes,
        activeSessionToken: sessionTokenHash,
        lastActivityAt: now,
        ipAddress,
        userAgent,
        questions: {
          create: selectedEntries.map((entry, index) => {
            const optionKeys = entry.snapshot.options.map((o) => o.optionKey);
            const optionOrder = quiz.shuffleOptions ? shuffleArray(optionKeys) : optionKeys;
            return {
              questionId: entry.questionId,
              questionVersionId: entry.questionVersionId,
              displayOrder: index + 1,
              marks: entry.marks,
              snapshotJson: entry.snapshot as unknown as Prisma.InputJsonValue,
              optionOrderJson: optionOrder as unknown as Prisma.InputJsonValue,
            };
          }),
        },
        events: {
          create: {
            eventType: AttemptEventType.ATTEMPT_STARTED,
            metadataJson: { attemptNumber: nextAttemptNumber },
          },
        },
      },
      select: { id: true },
    });

    return NextResponse.json(
      { attemptId: created.id, resumed: false, sessionTakeoverToken: sessionTokenHash },
      { status: 201 },
    );
  } catch {
    // Handle concurrent double-start race cleanly via unique (quizId, studentId, attemptNumber)
    const fallback = await db.attempt.findFirst({
      where: { quizId, studentId, status: AttemptStatus.IN_PROGRESS },
      select: { id: true },
    });
    if (fallback) {
      return NextResponse.json({ attemptId: fallback.id, resumed: true });
    }
    return apiError(409, "CONFLICT", "An attempt is already being created. Please retry.");
  }
}
