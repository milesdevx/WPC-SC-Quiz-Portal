import { type PrismaClient, ResultReleasePolicy } from "@/generated/prisma/client";
import type { RawQuestionSnapshot } from "./exam-engine";

export interface AutoGradeResult {
  isAutoGraded: boolean;
  needsManual: boolean;
  awardedMarks: number;
  maxMarks: number;
}

/**
 * Auto-grades objective question types using the pinned AttemptQuestion snapshot
 * so editing a question in the bank never alters historical grading.
 */
export function gradeQuestionAnswer(
  snapshot: RawQuestionSnapshot,
  answerJson: unknown,
  options: { allowNegativeMarking: boolean; allowPartialCredit: boolean },
): AutoGradeResult {
  const maxMarks = Number(snapshot.marks);

  if (snapshot.type === "SHORT_ANSWER" || snapshot.type === "ESSAY") {
    return { isAutoGraded: false, needsManual: true, awardedMarks: 0, maxMarks };
  }

  if (answerJson === null || answerJson === undefined || answerJson === "") {
    return { isAutoGraded: true, needsManual: false, awardedMarks: 0, maxMarks };
  }

  const negativePenalty = options.allowNegativeMarking
    ? Number((snapshot as { negativeMarks?: number }).negativeMarks ?? 0)
    : 0;
  const wrongScore = negativePenalty > 0 ? -negativePenalty : 0;

  if (snapshot.type === "SINGLE_CHOICE" || snapshot.type === "TRUE_FALSE") {
    const correct = snapshot.options.find((o) => o.isCorrect)?.optionKey;
    const isRight =
      typeof answerJson === "string" && correct !== undefined && answerJson === correct;
    return {
      isAutoGraded: true,
      needsManual: false,
      awardedMarks: isRight ? maxMarks : wrongScore,
      maxMarks,
    };
  }

  if (snapshot.type === "MULTIPLE_CHOICE") {
    const correctKeys = new Set(
      snapshot.options.filter((o) => o.isCorrect).map((o) => o.optionKey),
    );
    const chosen = Array.isArray(answerJson)
      ? Array.from(new Set(answerJson.filter((v): v is string => typeof v === "string")))
      : [];

    if (chosen.length === 0 || correctKeys.size === 0) {
      return { isAutoGraded: true, needsManual: false, awardedMarks: 0, maxMarks };
    }

    const hits = chosen.filter((k) => correctKeys.has(k)).length;
    const wrong = chosen.filter((k) => !correctKeys.has(k)).length;

    if (hits === correctKeys.size && wrong === 0) {
      return { isAutoGraded: true, needsManual: false, awardedMarks: maxMarks, maxMarks };
    }

    if (options.allowPartialCredit) {
      const ratio = Math.max(0, (hits - wrong) / correctKeys.size);
      const score = Number((ratio * maxMarks).toFixed(2));
      return { isAutoGraded: true, needsManual: false, awardedMarks: score, maxMarks };
    }

    return {
      isAutoGraded: true,
      needsManual: false,
      awardedMarks: wrongScore,
      maxMarks,
    };
  }

  if (snapshot.type === "MATCHING") {
    if (typeof answerJson !== "object" || Array.isArray(answerJson)) {
      return { isAutoGraded: true, needsManual: false, awardedMarks: 0, maxMarks };
    }
    const pairs = answerJson as Record<string, string>;
    const gradable = snapshot.options.filter((o) => Boolean(o.matchTarget));
    if (gradable.length === 0) {
      return { isAutoGraded: true, needsManual: false, awardedMarks: 0, maxMarks };
    }
    const correctCount = gradable.filter(
      (o) => (pairs[o.optionKey] ?? "").trim() === (o.matchTarget ?? "").trim(),
    ).length;
    const ratio = options.allowPartialCredit
      ? correctCount / gradable.length
      : correctCount === gradable.length
        ? 1
        : 0;
    return {
      isAutoGraded: true,
      needsManual: false,
      awardedMarks: Number((ratio * maxMarks).toFixed(2)),
      maxMarks,
    };
  }

  if (snapshot.type === "ORDERING") {
    const expected = snapshot.options.map((o) => o.optionKey);
    const chosen = Array.isArray(answerJson) ? (answerJson as string[]) : [];
    const exact =
      chosen.length === expected.length && expected.every((key, i) => chosen[i] === key);
    return {
      isAutoGraded: true,
      needsManual: false,
      awardedMarks: exact ? maxMarks : wrongScore,
      maxMarks,
    };
  }

  if (snapshot.type === "NUMERIC") {
    const keyObj = (snapshot.answerKeyJson ?? {}) as { value?: number; tolerance?: number };
    const submitted = Number(answerJson);
    if (typeof keyObj.value === "number" && !Number.isNaN(submitted)) {
      const tol = typeof keyObj.tolerance === "number" ? keyObj.tolerance : 0.001;
      const isRight = Math.abs(submitted - keyObj.value) <= tol;
      return {
        isAutoGraded: true,
        needsManual: false,
        awardedMarks: isRight ? maxMarks : wrongScore,
        maxMarks,
      };
    }
    return { isAutoGraded: false, needsManual: true, awardedMarks: 0, maxMarks };
  }

  if (snapshot.type === "FILL_IN_BLANK") {
    const keyObj = (snapshot.answerKeyJson ?? {}) as { accepted?: string[]; value?: string };
    const submitted = String(answerJson).trim().toLowerCase();
    const accepted = (keyObj.accepted ?? (keyObj.value ? [keyObj.value] : [])).map((s) =>
      s.trim().toLowerCase(),
    );
    if (accepted.length === 0) {
      return { isAutoGraded: false, needsManual: true, awardedMarks: 0, maxMarks };
    }
    return {
      isAutoGraded: true,
      needsManual: false,
      awardedMarks: accepted.includes(submitted) ? maxMarks : wrongScore,
      maxMarks,
    };
  }

  return { isAutoGraded: false, needsManual: true, awardedMarks: 0, maxMarks };
}

/**
 * Recomputes and persists Grade + Result rows for a submitted attempt inside a transaction.
 */
export async function gradeAttemptAndPersistResult(
  prisma: PrismaClient,
  attemptId: string,
): Promise<{ resultId: string; totalScore: number; maxScore: number; needsManual: boolean }> {
  const attempt = await prisma.attempt.findUniqueOrThrow({
    where: { id: attemptId },
    include: {
      quiz: {
        select: {
          id: true,
          passMarkPercent: true,
          allowNegativeMarking: true,
          allowPartialCredit: true,
          resultReleasePolicy: true,
          resultsReleasedAt: true,
        },
      },
      questions: { orderBy: { displayOrder: "asc" } },
      answers: { include: { grade: true } },
    },
  });

  const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  let totalScore = 0;
  let maxScore = 0;
  let needsManual = false;

  const autoGrades: Array<{
    attemptAnswerId: string;
    awardedMarks: number;
    maxMarks: number;
    isAutoGraded: boolean;
  }> = [];

  for (const aq of attempt.questions) {
    const snapshot = aq.snapshotJson as unknown as RawQuestionSnapshot;
    const ans = answerByQ.get(aq.questionId);
    const qMax = Number(aq.marks);
    maxScore += qMax;

    if (!ans) {
      if (snapshot.type === "SHORT_ANSWER" || snapshot.type === "ESSAY") {
        needsManual = true;
      }
      continue;
    }

    // Preserve already manually-graded scores
    if (ans.grade && !ans.grade.isAutoGraded) {
      totalScore += Number(ans.grade.awardedMarks);
      continue;
    }

    const graded = gradeQuestionAnswer(snapshot, ans.answerJson, {
      allowNegativeMarking: attempt.quiz.allowNegativeMarking,
      allowPartialCredit: attempt.quiz.allowPartialCredit,
    });

    if (graded.needsManual) {
      needsManual = true;
    } else {
      totalScore += graded.awardedMarks;
      autoGrades.push({
        attemptAnswerId: ans.id,
        awardedMarks: graded.awardedMarks,
        maxMarks: qMax,
        isAutoGraded: true,
      });
    }
  }

  const clampedTotal = Math.max(0, Number(totalScore.toFixed(2)));
  const percentage = maxScore > 0 ? Number(((clampedTotal / maxScore) * 100).toFixed(2)) : 0;
  const passed = percentage >= Number(attempt.quiz.passMarkPercent);

  const shouldReleaseNow =
    !needsManual &&
    (attempt.quiz.resultReleasePolicy === ResultReleasePolicy.AFTER_SUBMISSION ||
      attempt.quiz.resultsReleasedAt !== null);

  const result = await prisma.$transaction(async (tx) => {
    for (const g of autoGrades) {
      await tx.grade.upsert({
        where: { attemptAnswerId: g.attemptAnswerId },
        update: {
          awardedMarks: g.awardedMarks,
          maxMarks: g.maxMarks,
          isAutoGraded: true,
          gradedAt: new Date(),
        },
        create: {
          attemptAnswerId: g.attemptAnswerId,
          awardedMarks: g.awardedMarks,
          maxMarks: g.maxMarks,
          isAutoGraded: true,
        },
      });
    }

    return tx.result.upsert({
      where: { attemptId: attempt.id },
      update: {
        totalScore: clampedTotal,
        maxScore,
        percentage,
        passed,
        needsManualGrad: needsManual,
        gradedAt: needsManual ? null : new Date(),
        ...(shouldReleaseNow ? { releasedAt: new Date() } : {}),
      },
      create: {
        attemptId: attempt.id,
        quizId: attempt.quizId,
        studentId: attempt.studentId,
        totalScore: clampedTotal,
        maxScore,
        percentage,
        passed,
        needsManualGrad: needsManual,
        gradedAt: needsManual ? null : new Date(),
        releasedAt: shouldReleaseNow ? new Date() : null,
      },
      select: { id: true },
    });
  });

  return { resultId: result.id, totalScore: clampedTotal, maxScore, needsManual };
}

export function computeSummaryStats(scores: number[], passCount: number) {
  if (scores.length === 0) {
    return {
      count: 0,
      average: 0,
      highest: 0,
      lowest: 0,
      passRate: 0,
      distribution: [0, 0, 0, 0, 0],
    };
  }
  const sum = scores.reduce((a, b) => a + b, 0);
  const distribution = [0, 0, 0, 0, 0]; // 0-20, 20-40, 40-60, 60-80, 80-100
  for (const s of scores) {
    const idx = Math.min(4, Math.max(0, Math.floor(s / 20)));
    distribution[idx] = (distribution[idx] ?? 0) + 1;
  }
  return {
    count: scores.length,
    average: Number((sum / scores.length).toFixed(2)),
    highest: Math.max(...scores),
    lowest: Math.min(...scores),
    passRate: Number(((passCount / scores.length) * 100).toFixed(2)),
    distribution,
  };
}
