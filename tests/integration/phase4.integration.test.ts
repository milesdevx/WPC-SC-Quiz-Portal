import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Difficulty, QuestionType, Role, UserStatus } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 4 question bank integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  let deptId = "";
  let courseId = "";
  let instructorId = "";
  let questionId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const dept = await prisma.department.create({
      data: { code: `Q_${suffix}`, name: "Question Test Dept", colorHex: "#1b528c" },
    });
    deptId = dept.id;
    const course = await prisma.course.create({
      data: { departmentId: deptId, code: `QC_${suffix}`, title: "Question Test Course" },
    });
    courseId = course.id;
    const inst = await prisma.user.create({
      data: {
        role: Role.INSTRUCTOR,
        email: `q_inst_${suffix}@test.local`,
        fullName: "Q Instructor",
        passwordHash: "hash-not-used",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    instructorId = inst.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (questionId) await prisma.question.deleteMany({ where: { id: questionId } });
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    if (instructorId) await prisma.user.deleteMany({ where: { id: instructorId } });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    await prisma.$disconnect();
  });

  it("creates immutable versions so editing does not overwrite version 1", async () => {
    if (!prisma) return;
    const q = await prisma.question.create({
      data: {
        courseId,
        authorId: instructorId,
        type: QuestionType.SINGLE_CHOICE,
        difficulty: Difficulty.EASY,
        currentVersionNo: 1,
      },
    });
    questionId = q.id;

    await prisma.questionVersion.create({
      data: {
        questionId,
        versionNo: 1,
        stem: "Original stem v1",
        marks: 2,
        options: {
          create: [
            { optionKey: "A", text: "One", isCorrect: false, sortOrder: 0 },
            { optionKey: "B", text: "Two", isCorrect: true, sortOrder: 1 },
          ],
        },
      },
    });

    await prisma.$transaction([
      prisma.question.update({ where: { id: questionId }, data: { currentVersionNo: 2 } }),
      prisma.questionVersion.create({
        data: {
          questionId,
          versionNo: 2,
          stem: "Updated stem v2",
          marks: 3,
        },
      }),
    ]);

    const versions = await prisma.questionVersion.findMany({
      where: { questionId },
      orderBy: { versionNo: "asc" },
    });
    expect(versions).toHaveLength(2);
    expect(versions[0]?.stem).toBe("Original stem v1");
    expect(versions[1]?.stem).toBe("Updated stem v2");
  });
});
