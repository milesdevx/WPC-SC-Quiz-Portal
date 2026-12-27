import { AttemptEventType, AttemptStatus, type PrismaClient } from "@/generated/prisma/client";

export const EXAM_GRACE_MS = 10_000;
export const ACCESS_CODE_MAX_ATTEMPTS = 5;
export const ACCESS_CODE_WINDOW_MS = 15 * 60_000;

export interface RawOptionSnapshot {
  optionKey: string;
  text: string;
  isCorrect?: boolean;
  weight?: number | string;
  matchTarget?: string | null;
}

export interface RawQuestionSnapshot {
  questionId: string;
  questionVersionId: string;
  versionNo: number;
  type: string;
  stem: string;
  marks: number | string;
  mediaId?: string | null;
  explanation?: string | null;
  answerKeyJson?: unknown;
  options: RawOptionSnapshot[];
}

export interface StudentOptionPayload {
  optionKey: string;
  text: string;
}

export interface StudentQuestionPayload {
  questionId: string;
  displayOrder: number;
  type: string;
  stem: string;
  marks: number;
  mediaId: string | null;
  options: StudentOptionPayload[];
  /**
   * Shuffled pool of distinct match targets for MATCHING questions.
   * Never paired to optionKey so correct answers are never leaked.
   */
  matchChoices?: string[];
}

/**
 * Server-owned deadline: min(startedAt + duration + extraMinutes, quizCloseAt).
 */
export function computeAttemptDeadline(
  startedAt: Date,
  durationMinutes: number,
  extraMinutes: number,
  quizCloseAt: Date,
): Date {
  const durationEnd = startedAt.getTime() + (durationMinutes + extraMinutes) * 60_000;
  return new Date(Math.min(durationEnd, quizCloseAt.getTime()));
}

/**
 * Checks whether a save/submit arrives within deadline + network grace window.
 */
export function isWithinSubmissionDeadline(
  deadlineAt: Date,
  now = new Date(),
  graceMs = EXAM_GRACE_MS,
): boolean {
  return now.getTime() <= deadlineAt.getTime() + graceMs;
}

/**
 * Strips ALL correct-answer fields, weights, answer keys, match-target pairings, and explanations
 * before sending a question snapshot to a student during an attempt.
 *
 * - For MATCHING: exposes `matchChoices` as a separately shuffled list of target strings
 *   (no pairing back to optionKey).
 * - For ORDERING: guarantees items do NOT arrive in the original/correct order when >= 2 options exist.
 */
export function sanitizeSnapshotForStudent(
  snapshot: RawQuestionSnapshot,
  displayOrder: number,
  optionOrder?: string[] | null,
): StudentQuestionPayload {
  const optMap = new Map(snapshot.options.map((o) => [o.optionKey, o]));
  let orderedOptions =
    optionOrder && optionOrder.length > 0
      ? optionOrder.map((key) => optMap.get(key)).filter((o): o is RawOptionSnapshot => Boolean(o))
      : [...snapshot.options];

  // Guarantee ORDERING questions never arrive in their original (correct) order.
  if (snapshot.type === "ORDERING" && orderedOptions.length >= 2) {
    const originalKeys = snapshot.options.map((o) => o.optionKey).join("|");
    let currentKeys = orderedOptions.map((o) => o.optionKey).join("|");
    if (currentKeys === originalKeys) {
      orderedOptions = [...orderedOptions.slice(1), orderedOptions[0] as RawOptionSnapshot];
      currentKeys = orderedOptions.map((o) => o.optionKey).join("|");
      if (currentKeys === originalKeys) {
        orderedOptions = orderedOptions.reverse();
      }
    }
  }

  const base: StudentQuestionPayload = {
    questionId: snapshot.questionId,
    displayOrder,
    type: snapshot.type,
    stem: snapshot.stem,
    marks: Number(snapshot.marks),
    mediaId: snapshot.mediaId ?? null,
    options: orderedOptions.map((o) => ({
      optionKey: o.optionKey,
      text: o.text,
    })),
  };

  if (snapshot.type === "MATCHING") {
    const uniqueTargets = Array.from(
      new Set(
        snapshot.options
          .map((o) => o.matchTarget?.trim())
          .filter((t): t is string => Boolean(t && t.length > 0)),
      ),
    );
    let shuffledTargets = shuffleArray(uniqueTargets);
    if (uniqueTargets.length >= 2 && shuffledTargets.every((t, i) => t === uniqueTargets[i])) {
      shuffledTargets = [...shuffledTargets.slice(1), shuffledTargets[0] as string];
    }
    base.matchChoices = shuffledTargets;
  }

  return base;
}

/**
 * Fisher-Yates shuffle returning a new array.
 */
export function shuffleArray<T>(input: readonly T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j] as T;
    arr[j] = tmp as T;
  }
  return arr;
}

/**
 * Atomic, idempotent attempt finalization. Safe to call twice or concurrently:
 * only the first transition from IN_PROGRESS updates the row and logs the event.
 */
export async function submitAttemptIdempotent(
  prisma: PrismaClient,
  attemptId: string,
  targetStatus: AttemptStatus = AttemptStatus.SUBMITTED,
  eventMetadata?: Record<string, string | number | boolean>,
): Promise<{ transitioned: boolean; submittedAt: Date }> {
  const now = new Date();
  const eventType: AttemptEventType =
    targetStatus === AttemptStatus.AUTO_SUBMITTED
      ? AttemptEventType.AUTO_SUBMITTED
      : targetStatus === AttemptStatus.FORCE_SUBMITTED
        ? AttemptEventType.FORCE_SUBMITTED
        : AttemptEventType.MANUAL_SUBMITTED;

  const transitioned = await prisma.$transaction(async (tx) => {
    const res = await tx.attempt.updateMany({
      where: {
        id: attemptId,
        status: AttemptStatus.IN_PROGRESS,
      },
      data: {
        status: targetStatus,
        submittedAt: now,
      },
    });

    if (res.count === 1) {
      await tx.attemptEvent.create({
        data: {
          attemptId,
          eventType,
          ...(eventMetadata ? { metadataJson: eventMetadata } : {}),
        },
      });
      return true;
    }
    return false;
  });

  if (transitioned) {
    return { transitioned: true, submittedAt: now };
  }

  const existing = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { submittedAt: true },
  });
  return { transitioned: false, submittedAt: existing?.submittedAt ?? now };
}
