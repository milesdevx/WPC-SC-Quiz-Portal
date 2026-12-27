import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const rawTestUrl = process.env.TEST_DATABASE_URL;
if (!rawTestUrl) {
  throw new Error("TEST_DATABASE_URL is required (must end in _test).");
}
const dbName = new URL(rawTestUrl).pathname.slice(1);
if (!dbName.endsWith("_test")) {
  throw new Error(`Refusing to touch non-test database "${dbName}". Must end in _test.`);
}

const PREFIX = process.env.STUDENT_PREFIX ?? "LOAD_STU_";
const EXPECTED_STUDENTS = 500;
const EXPECTED_ANSWERS_PER_STUDENT = 3;
const isReset = process.argv.includes("--reset");

const adapter = new PrismaPg({ connectionString: rawTestUrl });
const prisma = new PrismaClient({ adapter });

async function main() {
  const students = await prisma.user.findMany({
    where: { studentId: { startsWith: PREFIX } },
    select: { id: true },
  });
  const studentIds = students.map((s) => s.id);

  if (isReset) {
    const attempts = await prisma.attempt.findMany({
      where: { studentId: { in: studentIds } },
      select: { id: true },
    });
    const attemptIds = attempts.map((a) => a.id);

    const [deletedAnswers, deletedEvents, deletedResults, deletedAttempts, deletedSessions] =
      await Promise.all([
        prisma.attemptAnswer.deleteMany({ where: { attemptId: { in: attemptIds } } }),
        prisma.attemptEvent.deleteMany({ where: { attemptId: { in: attemptIds } } }),
        prisma.result.deleteMany({ where: { studentId: { in: studentIds } } }),
        prisma.attempt.deleteMany({ where: { id: { in: attemptIds } } }),
        prisma.session.deleteMany({ where: { userId: { in: studentIds } } }),
      ]);

    console.log(
      JSON.stringify({
        mode: "reset",
        database: dbName,
        deletedAnswers: deletedAnswers.count,
        deletedEvents: deletedEvents.count,
        deletedResults: deletedResults.count,
        deletedAttempts: deletedAttempts.count,
        deletedSessions: deletedSessions.count,
      }),
    );
    return;
  }

  const submittedAttempts = await prisma.attempt.findMany({
    where: {
      studentId: { in: studentIds },
      status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "FORCE_SUBMITTED"] },
    },
    select: { id: true, studentId: true },
  });

  const uniqueStudentsWithAttempt = new Set(submittedAttempts.map((a) => a.studentId));
  const totalAnswers = await prisma.attemptAnswer.count({
    where: { attemptId: { in: submittedAttempts.map((a) => a.id) } },
  });

  const summary = {
    mode: "verify",
    database: dbName,
    totalStudents: studentIds.length,
    submittedAttempts: submittedAttempts.length,
    uniqueStudentsSubmitted: uniqueStudentsWithAttempt.size,
    duplicateAttempts: submittedAttempts.length - uniqueStudentsWithAttempt.size,
    savedAnswers: totalAnswers,
    expectedAttempts: EXPECTED_STUDENTS,
    expectedAnswers: EXPECTED_STUDENTS * EXPECTED_ANSWERS_PER_STUDENT,
  };

  console.log(JSON.stringify(summary, null, 2));

  if (
    submittedAttempts.length !== EXPECTED_STUDENTS ||
    uniqueStudentsWithAttempt.size !== EXPECTED_STUDENTS ||
    totalAnswers !== EXPECTED_STUDENTS * EXPECTED_ANSWERS_PER_STUDENT
  ) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("[k6-verify] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
