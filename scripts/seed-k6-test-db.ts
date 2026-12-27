import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, QuizStatus, Role, UserStatus } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const rawTestUrl = process.env.TEST_DATABASE_URL;
if (!rawTestUrl) {
  throw new Error("TEST_DATABASE_URL is required. Never seed load-test accounts in dev/prod.");
}
const dbName = new URL(rawTestUrl).pathname.slice(1);
if (!dbName.endsWith("_test")) {
  throw new Error(`Refusing to seed non-test database "${dbName}". Must end in _test.`);
}

const PREFIX = process.env.STUDENT_PREFIX ?? "LOAD_STU_";
const PASSWORD = process.env.STUDENT_PASSWORD ?? "LoadTestPass2026";
const ACCESS_CODE = process.env.QUIZ_ACCESS_CODE ?? "LOAD2026";
const COUNT = 500;

const adapter = new PrismaPg({ connectionString: rawTestUrl });
const prisma = new PrismaClient({ adapter });

async function main() {
  const dept = await prisma.department.upsert({
    where: { code: "LOAD" },
    update: {},
    create: { code: "LOAD", name: "Load Test Dept", colorHex: "#1b528c" },
  });

  const term = await prisma.term.upsert({
    where: { code: "LOAD-TERM" },
    update: {},
    create: {
      code: "LOAD-TERM",
      name: "Load Test Term",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2028-01-31T00:00:00Z"),
      isCurrent: false,
    },
  });

  const course = await prisma.course.upsert({
    where: { code: "LOAD-101" },
    update: {},
    create: { departmentId: dept.id, code: "LOAD-101", title: "Load Test Course" },
  });

  const section = await prisma.section.upsert({
    where: { courseId_termId_code: { courseId: course.id, termId: term.id, code: "LOAD-A" } },
    update: {},
    create: { courseId: course.id, termId: term.id, code: "LOAD-A", name: "Load Section A" },
  });

  const sharedHash = await hashPassword(PASSWORD);
  const instructor = await prisma.user.upsert({
    where: { email: "load-instructor@test.local" },
    update: { passwordHash: sharedHash },
    create: {
      role: Role.INSTRUCTOR,
      email: "load-instructor@test.local",
      fullName: "Load Instructor",
      passwordHash: sharedHash,
      departmentId: dept.id,
      status: UserStatus.ACTIVE,
    },
  });

  // Seed 500 distinct student accounts idempotently
  await prisma.user.createMany({
    data: Array.from({ length: COUNT }, (_, i) => ({
      role: Role.STUDENT,
      studentId: `${PREFIX}${String(i + 1).padStart(4, "0")}`,
      fullName: `Load Student ${i + 1}`,
      passwordHash: sharedHash,
      departmentId: dept.id,
      status: UserStatus.ACTIVE,
    })),
    skipDuplicates: true,
  });

  const students = await prisma.user.findMany({
    where: { studentId: { startsWith: PREFIX } },
    select: { id: true },
  });

  await prisma.enrollment.createMany({
    data: students.map((s) => ({ studentId: s.id, sectionId: section.id })),
    skipDuplicates: true,
  });

  // Create 3 sample questions if missing
  const existingQuestions = await prisma.question.findMany({
    where: { courseId: course.id },
    include: { versions: { orderBy: { versionNo: "desc" }, take: 1 } },
  });

  if (existingQuestions.length < 3) {
    for (let i = existingQuestions.length; i < 3; i++) {
      const q = await prisma.question.create({
        data: {
          courseId: course.id,
          authorId: instructor.id,
          type: "SINGLE_CHOICE",
          difficulty: "EASY",
          versions: {
            create: {
              versionNo: 1,
              stem: `Load test question ${i + 1}`,
              marks: 1,
              options: {
                create: [
                  { optionKey: "A", text: "Choice A", isCorrect: true, sortOrder: 0 },
                  { optionKey: "B", text: "Choice B", isCorrect: false, sortOrder: 1 },
                ],
              },
            },
          },
        },
        include: { versions: { orderBy: { versionNo: "desc" }, take: 1 } },
      });
      existingQuestions.push(q);
    }
  }

  const accessCodeHash = await hashPassword(ACCESS_CODE);
  const quiz = await prisma.quiz.create({
    data: {
      courseId: course.id,
      creatorId: instructor.id,
      title: `Load Test Quiz (${Date.now()})`,
      status: QuizStatus.PUBLISHED,
      openAt: new Date(Date.now() - 3600_000),
      closeAt: new Date(Date.now() + 86_400_000),
      durationMinutes: 30,
      maxAttempts: 1,
      accessCodeHash,
      assignments: { create: [{ sectionId: section.id }] },
      questions: {
        create: existingQuestions
          .filter((q) => q.versions[0])
          .map((q, idx) => ({
            questionId: q.id,
            questionVersionId: q.versions[0]?.id ?? "",
            sortOrder: idx,
          })),
      },
    },
    select: { id: true },
  });

  console.log(
    JSON.stringify({
      database: dbName,
      studentsSeeded: students.length,
      quizId: quiz.id,
      accessCode: ACCESS_CODE,
    }),
  );
}

main()
  .catch((error) => {
    console.error("[k6-seed] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
