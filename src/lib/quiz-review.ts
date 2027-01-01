import type { PrismaClient } from "@/generated/prisma/client";

export const DEFAULT_QUESTIONS_PER_PAGE = 1;
export const MIN_QUESTIONS_PER_PAGE = 1;
export const MAX_QUESTIONS_PER_PAGE = 10;

export function clampQuestionsPerPage(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_QUESTIONS_PER_PAGE;
  return Math.min(MAX_QUESTIONS_PER_PAGE, Math.max(MIN_QUESTIONS_PER_PAGE, Math.floor(num)));
}

function reviewSettingKey(quizId: string): string {
  return `quiz_review:${quizId}`;
}

export async function getQuizShowAnswers(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
): Promise<boolean> {
  const row = await prisma.setting.findUnique({
    where: { key: reviewSettingKey(quizId) },
    select: { valueJson: true },
  });
  if (!row || typeof row.valueJson !== "object" || row.valueJson === null) {
    return false;
  }
  return Boolean((row.valueJson as { showAnswers?: unknown }).showAnswers);
}

export async function getQuizShowAnswersMap(
  prisma: Pick<PrismaClient, "setting">,
  quizIds: string[],
): Promise<Map<string, boolean>> {
  const uniqueIds = Array.from(new Set(quizIds));
  const map = new Map<string, boolean>();
  if (uniqueIds.length === 0) return map;

  const keys = uniqueIds.map(reviewSettingKey);
  const rows = await prisma.setting.findMany({
    where: { key: { in: keys } },
    select: { key: true, valueJson: true },
  });

  for (const row of rows) {
    const quizId = row.key.replace(/^quiz_review:/, "");
    const show =
      typeof row.valueJson === "object" && row.valueJson !== null
        ? Boolean((row.valueJson as { showAnswers?: unknown }).showAnswers)
        : false;
    map.set(quizId, show);
  }
  return map;
}

export async function setQuizShowAnswers(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
  showAnswers: boolean,
): Promise<void> {
  const key = reviewSettingKey(quizId);
  await prisma.setting.upsert({
    where: { key },
    update: {
      valueJson: { showAnswers },
      description: "Whether students can view exam questions and answers after grading release.",
    },
    create: {
      key,
      valueJson: { showAnswers },
      description: "Whether students can view exam questions and answers after grading release.",
    },
  });
}

function singleSessionKey(quizId: string): string {
  return `quiz_session_lock:${quizId}`;
}

export async function getQuizLockSingleSession(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
): Promise<boolean> {
  const row = await prisma.setting.findUnique({
    where: { key: singleSessionKey(quizId) },
    select: { valueJson: true },
  });
  if (!row || typeof row.valueJson !== "object" || row.valueJson === null) {
    return false;
  }
  return Boolean((row.valueJson as { lockSingleSession?: unknown }).lockSingleSession);
}

export async function setQuizLockSingleSession(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
  lockSingleSession: boolean,
): Promise<void> {
  const key = singleSessionKey(quizId);
  await prisma.setting.upsert({
    where: { key },
    update: {
      valueJson: { lockSingleSession },
      description:
        "Prevents students from opening or resuming the same active attempt on another device until unlocked by the instructor.",
    },
    create: {
      key,
      valueJson: { lockSingleSession },
      description:
        "Prevents students from opening or resuming the same active attempt on another device until unlocked by the instructor.",
    },
  });
}

function questionsPerPageKey(quizId: string): string {
  return `quiz_questions_per_page:${quizId}`;
}

function attemptDisplayKey(attemptId: string): string {
  return `attempt_display:${attemptId}`;
}

export async function getQuizQuestionsPerPage(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
): Promise<number> {
  const row = await prisma.setting.findUnique({
    where: { key: questionsPerPageKey(quizId) },
    select: { valueJson: true },
  });
  if (!row || typeof row.valueJson !== "object" || row.valueJson === null) {
    return DEFAULT_QUESTIONS_PER_PAGE;
  }
  return clampQuestionsPerPage((row.valueJson as { questionsPerPage?: unknown }).questionsPerPage);
}

export async function setQuizQuestionsPerPage(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
  questionsPerPage: number,
): Promise<number> {
  const value = clampQuestionsPerPage(questionsPerPage);
  const key = questionsPerPageKey(quizId);
  await prisma.setting.upsert({
    where: { key },
    update: {
      valueJson: { questionsPerPage: value },
      description: "Number of questions displayed per page for new examination attempts (1-10).",
    },
    create: {
      key,
      valueJson: { questionsPerPage: value },
      description: "Number of questions displayed per page for new examination attempts (1-10).",
    },
  });
  return value;
}

export async function setAttemptQuestionsPerPage(
  prisma: Pick<PrismaClient, "setting">,
  attemptId: string,
  questionsPerPage: number,
): Promise<void> {
  const value = clampQuestionsPerPage(questionsPerPage);
  const key = attemptDisplayKey(attemptId);
  await prisma.setting.upsert({
    where: { key },
    update: {
      valueJson: { questionsPerPage: value },
      description: "Display page size captured when the attempt started.",
    },
    create: {
      key,
      valueJson: { questionsPerPage: value },
      description: "Display page size captured when the attempt started.",
    },
  });
}

function suspiciousMonitoringKey(quizId: string): string {
  return `quiz_suspicious_monitoring:${quizId}`;
}

export async function getQuizSuspiciousMonitoring(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
): Promise<boolean> {
  const row = await prisma.setting.findUnique({
    where: { key: suspiciousMonitoringKey(quizId) },
    select: { valueJson: true },
  });
  if (!row || typeof row.valueJson !== "object" || row.valueJson === null) {
    // Preserve existing monitoring behavior as default ON for quizzes without an override.
    return true;
  }
  const value = (row.valueJson as { enabled?: unknown }).enabled;
  return typeof value === "boolean" ? value : true;
}

export async function setQuizSuspiciousMonitoring(
  prisma: Pick<PrismaClient, "setting">,
  quizId: string,
  enabled: boolean,
): Promise<boolean> {
  const key = suspiciousMonitoringKey(quizId);
  await prisma.setting.upsert({
    where: { key },
    update: {
      valueJson: { enabled },
      description:
        "Whether optional browser-level suspicious activity events (tab switching, window blur) are recorded for this quiz.",
    },
    create: {
      key,
      valueJson: { enabled },
      description:
        "Whether optional browser-level suspicious activity events (tab switching, window blur) are recorded for this quiz.",
    },
  });
  return enabled;
}

export async function getAttemptQuestionsPerPage(
  prisma: Pick<PrismaClient, "setting">,
  attemptId: string,
  fallbackQuizId?: string,
): Promise<number> {
  const row = await prisma.setting.findUnique({
    where: { key: attemptDisplayKey(attemptId) },
    select: { valueJson: true },
  });
  if (row && typeof row.valueJson === "object" && row.valueJson !== null) {
    return clampQuestionsPerPage(
      (row.valueJson as { questionsPerPage?: unknown }).questionsPerPage,
    );
  }
  if (fallbackQuizId) {
    return getQuizQuestionsPerPage(prisma, fallbackQuizId);
  }
  return DEFAULT_QUESTIONS_PER_PAGE;
}
