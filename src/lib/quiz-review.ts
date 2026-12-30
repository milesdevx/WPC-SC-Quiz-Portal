import type { PrismaClient } from "@/generated/prisma/client";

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
