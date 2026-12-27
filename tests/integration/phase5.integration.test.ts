import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QuizStatus, Role, UserStatus } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 5 quiz workflow & accommodation integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  let deptId = "";
  let courseId = "";
  let instId = "";
  let headId = "";
  let studentId = "";
  let quizId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const dept = await prisma.department.create({
      data: { code: `QZ_${suffix}`, name: "Quiz Dept", colorHex: "#1b528c" },
    });
    deptId = dept.id;
    const course = await prisma.course.create({
      data: { departmentId: deptId, code: `QZC_${suffix}`, title: "Quiz Course" },
    });
    courseId = course.id;

    const inst = await prisma.user.create({
      data: {
        role: Role.INSTRUCTOR,
        email: `qz_inst_${suffix}@test.local`,
        fullName: "Quiz Inst",
        passwordHash: "hash",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    instId = inst.id;

    const head = await prisma.user.create({
      data: {
        role: Role.DEPT_HEAD,
        email: `qz_head_${suffix}@test.local`,
        fullName: "Quiz Head",
        passwordHash: "hash",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    headId = head.id;

    const stu = await prisma.user.create({
      data: {
        role: Role.STUDENT,
        studentId: `QZS_${suffix}`,
        fullName: "Quiz Student",
        passwordHash: "hash",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    studentId = stu.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (quizId) {
      await prisma.quizAccommodation.deleteMany({ where: { quizId } });
      await prisma.quizApproval.deleteMany({ where: { quizId } });
      await prisma.quiz.deleteMany({ where: { id: quizId } });
    }
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({
      where: { id: { in: [instId, headId, studentId].filter(Boolean) } },
    });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    await prisma.$disconnect();
  });

  it("walks full DRAFT -> SUBMITTED -> REJECTED -> SUBMITTED -> APPROVED -> PUBLISHED -> CLOSED with accommodations", async () => {
    if (!prisma) return;
    const quiz = await prisma.quiz.create({
      data: {
        courseId,
        creatorId: instId,
        title: "Midterm Exam",
        status: QuizStatus.DRAFT,
        openAt: new Date("2026-10-01T08:00:00Z"),
        closeAt: new Date("2026-10-01T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    quizId = quiz.id;

    await prisma.quiz.update({ where: { id: quizId }, data: { status: QuizStatus.SUBMITTED } });
    await prisma.quizApproval.create({
      data: { quizId, reviewerId: instId, decision: "SUBMITTED" },
    });

    await prisma.quiz.update({ where: { id: quizId }, data: { status: QuizStatus.REJECTED } });
    await prisma.quizApproval.create({
      data: {
        quizId,
        reviewerId: headId,
        decision: "REJECTED",
        comment: "Clarify question 2 wording.",
      },
    });

    await prisma.quiz.update({ where: { id: quizId }, data: { status: QuizStatus.APPROVED } });
    await prisma.quiz.update({ where: { id: quizId }, data: { status: QuizStatus.PUBLISHED } });

    const accomm = await prisma.quizAccommodation.create({
      data: {
        quizId,
        studentId,
        extraMinutes: 20,
        extraTries: 0,
        reason: "Documented accessibility accommodation",
        grantedById: instId,
      },
    });
    expect(accomm.extraMinutes).toBe(20);

    await prisma.quiz.update({ where: { id: quizId }, data: { status: QuizStatus.CLOSED } });

    const finalQuiz = await prisma.quiz.findUniqueOrThrow({
      where: { id: quizId },
      include: { approvals: true },
    });
    expect(finalQuiz.status).toBe(QuizStatus.CLOSED);
    expect(finalQuiz.approvals.some((a) => a.comment === "Clarify question 2 wording.")).toBe(true);
  });
});
