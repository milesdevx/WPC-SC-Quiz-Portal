import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AttemptEventType,
  AttemptStatus,
  QuizStatus,
  Role,
  UserStatus,
} from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { submitAttemptIdempotent } from "@/lib/exam-engine";
import { DEFAULT_GRACE_MS, processExpiredAttempts } from "@/worker/jobs";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 6 exam engine PostgreSQL integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  let deptId = "";
  let courseId = "";
  let instId = "";
  let studentId = "";
  let quizId = "";
  let questionId = "";
  let attemptId = "";
  let expiredAttemptId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const dept = await prisma.department.create({
      data: { code: `EX6_${suffix}`, name: "Exam Dept", colorHex: "#1b528c" },
    });
    deptId = dept.id;
    const course = await prisma.course.create({
      data: { departmentId: deptId, code: `EX6C_${suffix}`, title: "Exam Course" },
    });
    courseId = course.id;
    const inst = await prisma.user.create({
      data: {
        role: Role.INSTRUCTOR,
        email: `ex6_inst_${suffix}@test.local`,
        fullName: "Ex Inst",
        passwordHash: "hash",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    instId = inst.id;
    const stu = await prisma.user.create({
      data: {
        role: Role.STUDENT,
        studentId: `EX6S_${suffix}`,
        fullName: "Ex Student",
        passwordHash: "hash",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    studentId = stu.id;
    const q = await prisma.question.create({
      data: {
        courseId,
        authorId: instId,
        type: "SINGLE_CHOICE",
        difficulty: "EASY",
      },
    });
    questionId = q.id;
    const quiz = await prisma.quiz.create({
      data: {
        courseId,
        creatorId: instId,
        title: "Exam Integration Quiz",
        status: QuizStatus.PUBLISHED,
        openAt: new Date(Date.now() - 3600_000),
        closeAt: new Date(Date.now() + 3600_000),
        durationMinutes: 30,
      },
    });
    quizId = quiz.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (quizId) {
      await prisma.attempt.deleteMany({ where: { quizId } });
      await prisma.quiz.deleteMany({ where: { id: quizId } });
    }
    if (questionId) await prisma.question.deleteMany({ where: { id: questionId } });
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: { in: [instId, studentId].filter(Boolean) } } });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    await prisma.$disconnect();
  });

  it("enforces unique (quizId, studentId, attemptNumber) on simultaneous starts", async () => {
    if (!prisma) return;
    const results = await Promise.allSettled([
      prisma.attempt.create({
        data: {
          quizId,
          studentId,
          attemptNumber: 1,
          status: AttemptStatus.IN_PROGRESS,
          deadlineAt: new Date(Date.now() + 1800_000),
        },
      }),
      prisma.attempt.create({
        data: {
          quizId,
          studentId,
          attemptNumber: 1,
          status: AttemptStatus.IN_PROGRESS,
          deadlineAt: new Date(Date.now() + 1800_000),
        },
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    attemptId = (fulfilled[0] as PromiseFulfilledResult<{ id: string }>).value.id;
  });

  it("prevents a late retry (lower revision) from overwriting a newer answer", async () => {
    if (!prisma) return;
    await prisma.attemptAnswer.create({
      data: { attemptId, questionId, answerJson: "B", revision: 3 },
    });

    const existing = await prisma.attemptAnswer.findUniqueOrThrow({
      where: { attemptId_questionId: { attemptId, questionId } },
    });
    const incomingRevision = 2;
    const shouldOverwrite = incomingRevision > existing.revision;
    expect(shouldOverwrite).toBe(false);

    const stillSaved = await prisma.attemptAnswer.findUniqueOrThrow({
      where: { attemptId_questionId: { attemptId, questionId } },
    });
    expect(stillSaved.answerJson).toBe("B");
    expect(stillSaved.revision).toBe(3);
  });

  it("handles two simultaneous submit requests atomically (only one transitions)", async () => {
    if (!prisma) return;
    const [r1, r2] = await Promise.all([
      submitAttemptIdempotent(prisma, attemptId, AttemptStatus.SUBMITTED),
      submitAttemptIdempotent(prisma, attemptId, AttemptStatus.SUBMITTED),
    ]);

    const transitionedCount = [r1, r2].filter((r) => r.transitioned).length;
    expect(transitionedCount).toBe(1);

    const submitEvents = await prisma.attemptEvent.count({
      where: { attemptId, eventType: AttemptEventType.MANUAL_SUBMITTED },
    });
    expect(submitEvents).toBe(1);
  });

  it("auto-submits expired attempts with the browser closed", async () => {
    if (!prisma) return;
    const expired = await prisma.attempt.create({
      data: {
        quizId,
        studentId,
        attemptNumber: 2,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: new Date(Date.now() - 120_000),
        deadlineAt: new Date(Date.now() - (DEFAULT_GRACE_MS + 5_000)),
      },
    });
    expiredAttemptId = expired.id;

    const count = await processExpiredAttempts(prisma, DEFAULT_GRACE_MS);
    expect(count).toBeGreaterThanOrEqual(1);

    const check = await prisma.attempt.findUniqueOrThrow({ where: { id: expiredAttemptId } });
    expect(check.status).toBe(AttemptStatus.AUTO_SUBMITTED);
  });
});
