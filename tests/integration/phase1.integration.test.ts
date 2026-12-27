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
import { DEFAULT_GRACE_MS, processExpiredAttempts } from "@/worker/jobs";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 1 PostgreSQL integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  let departmentId = "";
  let courseId = "";
  let instructorId = "";
  let studentId = "";
  let quizId = "";
  let expiredAttemptId = "";
  let activeAttemptId = "";

  beforeAll(async () => {
    if (!prisma) return;
    await prisma.$queryRaw`SELECT 1`;

    const suffix = Date.now().toString(36);
    const dept = await prisma.department.create({
      data: {
        code: `TST_${suffix}`,
        name: "Integration Test Dept",
        colorHex: "#1b528c",
      },
    });
    departmentId = dept.id;

    const course = await prisma.course.create({
      data: {
        departmentId,
        code: `CRS_${suffix}`,
        title: "Integration Test Course",
      },
    });
    courseId = course.id;

    const instructor = await prisma.user.create({
      data: {
        role: Role.INSTRUCTOR,
        email: `inst_${suffix}@test.local`,
        fullName: "Test Instructor",
        passwordHash: "hash-not-used-in-worker-test",
        status: UserStatus.ACTIVE,
        departmentId,
      },
    });
    instructorId = instructor.id;

    const student = await prisma.user.create({
      data: {
        role: Role.STUDENT,
        studentId: `STU_${suffix}`,
        email: `stu_${suffix}@test.local`,
        fullName: "Test Student",
        passwordHash: "hash-not-used-in-worker-test",
        status: UserStatus.ACTIVE,
        departmentId,
      },
    });
    studentId = student.id;

    const quiz = await prisma.quiz.create({
      data: {
        courseId,
        creatorId: instructorId,
        title: "Auto-Submit Integration Quiz",
        status: QuizStatus.PUBLISHED,
        openAt: new Date(Date.now() - 3600_000),
        closeAt: new Date(Date.now() + 3600_000),
        durationMinutes: 15,
      },
    });
    quizId = quiz.id;

    const expiredAttempt = await prisma.attempt.create({
      data: {
        quizId,
        studentId,
        attemptNumber: 1,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: new Date(Date.now() - 120_000),
        deadlineAt: new Date(Date.now() - (DEFAULT_GRACE_MS + 5_000)),
      },
    });
    expiredAttemptId = expiredAttempt.id;

    const activeAttempt = await prisma.attempt.create({
      data: {
        quizId,
        studentId,
        attemptNumber: 2,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: new Date(),
        deadlineAt: new Date(Date.now() + 600_000),
      },
    });
    activeAttemptId = activeAttempt.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (quizId) {
      await prisma.attempt.deleteMany({ where: { quizId } });
      await prisma.quiz.deleteMany({ where: { id: quizId } });
    }
    if (courseId) {
      await prisma.course.deleteMany({ where: { id: courseId } });
    }
    if (studentId || instructorId) {
      await prisma.user.deleteMany({
        where: { id: { in: [studentId, instructorId].filter(Boolean) } },
      });
    }
    if (departmentId) {
      await prisma.department.deleteMany({ where: { id: departmentId } });
    }
    await prisma.$disconnect();
  });

  it("connects to the separate test database", async () => {
    expect(prisma).not.toBeNull();
    if (!prisma) return;
    const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    expect(rows[0]?.ok).toBe(1);
  });

  it("auto-submits expired attempts and leaves active attempts untouched", async () => {
    if (!prisma) return;
    const firstRunCount = await processExpiredAttempts(prisma, DEFAULT_GRACE_MS);
    expect(firstRunCount).toBeGreaterThanOrEqual(1);

    const expired = await prisma.attempt.findUniqueOrThrow({
      where: { id: expiredAttemptId },
      include: { events: true },
    });
    expect(expired.status).toBe(AttemptStatus.AUTO_SUBMITTED);
    expect(expired.submittedAt).not.toBeNull();
    expect(expired.events.some((e) => e.eventType === AttemptEventType.AUTO_SUBMITTED)).toBe(true);

    const active = await prisma.attempt.findUniqueOrThrow({
      where: { id: activeAttemptId },
    });
    expect(active.status).toBe(AttemptStatus.IN_PROGRESS);
    expect(active.submittedAt).toBeNull();

    // Calling again is idempotent
    const secondRunCount = await processExpiredAttempts(prisma, DEFAULT_GRACE_MS);
    expect(secondRunCount).toBe(0);
  });
});
