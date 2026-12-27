import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";
import {
  Difficulty,
  PrismaClient,
  QuestionType,
  QuizStatus,
  Role,
  UserStatus,
} from "../src/generated/prisma/client";

// ---------------------------------------------------------------------------
// Safety Guards
// ---------------------------------------------------------------------------

if (process.env.NODE_ENV === "production") {
  console.error("[seed-demo] REFUSED: Cannot run demo seed when NODE_ENV=production.");
  process.exit(1);
}

if (process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("[seed-demo] REFUSED: Set ALLOW_DEMO_SEED=true to run the demo seed script.");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("[seed-demo] REFUSED: DATABASE_URL is not set.");
  process.exit(1);
}

let dbUrl: URL;
try {
  dbUrl = new URL(connectionString);
} catch {
  console.error("[seed-demo] REFUSED: DATABASE_URL is not a valid URL.");
  process.exit(1);
}

const allowedHosts = new Set(["localhost", "127.0.0.1", "::1"]);
if (!allowedHosts.has(dbUrl.hostname.toLowerCase())) {
  console.error(
    `[seed-demo] REFUSED: Demo seed only runs on localhost databases (got "${dbUrl.hostname}").`,
  );
  process.exit(1);
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function hashArgon2id(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

interface DemoQuestionDef {
  key: string;
  course: "c1" | "c2";
  topic: "t1" | "t2";
  type: QuestionType;
  difficulty: Difficulty;
  marks: number;
  stem: string;
  explanation: string;
  answerKeyJson?: object;
  options?: Array<{
    optionKey: string;
    text: string;
    isCorrect: boolean;
    weight?: number;
    matchTarget?: string;
  }>;
}

const DEMO_QUESTIONS: DemoQuestionDef[] = [
  {
    key: "DEMO-Q01",
    course: "c1",
    topic: "t1",
    type: QuestionType.SINGLE_CHOICE,
    difficulty: Difficulty.EASY,
    marks: 2,
    stem: "DEMO Q1: Which OSI layer is responsible for logical addressing (IP)?",
    explanation: "The Network layer (Layer 3) handles logical IP addressing and routing.",
    options: [
      { optionKey: "A", text: "Physical layer", isCorrect: false },
      { optionKey: "B", text: "Data Link layer", isCorrect: false },
      { optionKey: "C", text: "Network layer", isCorrect: true },
      { optionKey: "D", text: "Transport layer", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q02",
    course: "c1",
    topic: "t1",
    type: QuestionType.SINGLE_CHOICE,
    difficulty: Difficulty.EASY,
    marks: 2,
    stem: "DEMO Q2: What is the default subnet mask for a Class C IPv4 network?",
    explanation: "A standard Class C network uses /24, which is 255.255.255.0.",
    options: [
      { optionKey: "A", text: "255.0.0.0", isCorrect: false },
      { optionKey: "B", text: "255.255.0.0", isCorrect: false },
      { optionKey: "C", text: "255.255.255.0", isCorrect: true },
      { optionKey: "D", text: "255.255.255.128", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q03",
    course: "c1",
    topic: "t1",
    type: QuestionType.SINGLE_CHOICE,
    difficulty: Difficulty.MEDIUM,
    marks: 2,
    stem: "DEMO Q3: Which protocol automatically assigns IP addresses on a LAN?",
    explanation: "DHCP dynamically leases IP addresses, masks, and gateway settings.",
    options: [
      { optionKey: "A", text: "DNS", isCorrect: false },
      { optionKey: "B", text: "DHCP", isCorrect: true },
      { optionKey: "C", text: "FTP", isCorrect: false },
      { optionKey: "D", text: "SNMP", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q04",
    course: "c1",
    topic: "t1",
    type: QuestionType.MULTIPLE_CHOICE,
    difficulty: Difficulty.MEDIUM,
    marks: 3,
    stem: "DEMO Q4: Which two protocols operate at the Transport layer (Layer 4)?",
    explanation: "TCP and UDP are the primary Transport layer protocols.",
    options: [
      { optionKey: "A", text: "TCP", isCorrect: true, weight: 0.5 },
      { optionKey: "B", text: "UDP", isCorrect: true, weight: 0.5 },
      { optionKey: "C", text: "ARP", isCorrect: false, weight: 0 },
      { optionKey: "D", text: "ICMP", isCorrect: false, weight: 0 },
    ],
  },
  {
    key: "DEMO-Q05",
    course: "c1",
    topic: "t1",
    type: QuestionType.MULTIPLE_CHOICE,
    difficulty: Difficulty.HARD,
    marks: 3,
    stem: "DEMO Q5: Select all valid private IPv4 address ranges (RFC 1918).",
    explanation: "10.0.0.0/8, 172.16.0.0/12, and 192.168.0.0/16 are RFC 1918 private blocks.",
    options: [
      { optionKey: "A", text: "10.0.0.0/8", isCorrect: true, weight: 0.34 },
      { optionKey: "B", text: "172.16.0.0/12", isCorrect: true, weight: 0.33 },
      { optionKey: "C", text: "192.168.0.0/16", isCorrect: true, weight: 0.33 },
      { optionKey: "D", text: "8.8.8.0/24", isCorrect: false, weight: 0 },
    ],
  },
  {
    key: "DEMO-Q06",
    course: "c1",
    topic: "t1",
    type: QuestionType.TRUE_FALSE,
    difficulty: Difficulty.EASY,
    marks: 1,
    stem: "DEMO Q6: A Layer 2 switch forwards frames based on MAC addresses.",
    explanation: "Layer 2 switches learn and forward Ethernet frames using MAC address tables.",
    options: [
      { optionKey: "T", text: "True", isCorrect: true },
      { optionKey: "F", text: "False", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q07",
    course: "c1",
    topic: "t1",
    type: QuestionType.TRUE_FALSE,
    difficulty: Difficulty.EASY,
    marks: 1,
    stem: "DEMO Q7: HTTPS uses TCP port 80 by default.",
    explanation: "HTTPS uses TCP port 443; HTTP uses port 80.",
    options: [
      { optionKey: "T", text: "True", isCorrect: false },
      { optionKey: "F", text: "False", isCorrect: true },
    ],
  },
  {
    key: "DEMO-Q08",
    course: "c1",
    topic: "t1",
    type: QuestionType.MATCHING,
    difficulty: Difficulty.MEDIUM,
    marks: 4,
    stem: "DEMO Q8: Match each network protocol to its default TCP/UDP port.",
    explanation: "SSH=22, DNS=53, HTTP=80, HTTPS=443.",
    options: [
      { optionKey: "P1", text: "SSH", isCorrect: true, matchTarget: "22" },
      { optionKey: "P2", text: "DNS", isCorrect: true, matchTarget: "53" },
      { optionKey: "P3", text: "HTTP", isCorrect: true, matchTarget: "80" },
      { optionKey: "P4", text: "HTTPS", isCorrect: true, matchTarget: "443" },
    ],
  },
  {
    key: "DEMO-Q09",
    course: "c1",
    topic: "t1",
    type: QuestionType.ORDERING,
    difficulty: Difficulty.MEDIUM,
    marks: 3,
    stem: "DEMO Q9: Order the DHCP DORA handshake steps from first to last.",
    explanation: "DHCP follows Discover, Offer, Request, Acknowledge.",
    answerKeyJson: { correctOrder: ["S1", "S2", "S3", "S4"] },
    options: [
      { optionKey: "S1", text: "Discover", isCorrect: true },
      { optionKey: "S2", text: "Offer", isCorrect: true },
      { optionKey: "S3", text: "Request", isCorrect: true },
      { optionKey: "S4", text: "Acknowledge", isCorrect: true },
    ],
  },
  {
    key: "DEMO-Q10",
    course: "c1",
    topic: "t1",
    type: QuestionType.FILL_IN_BLANK,
    difficulty: Difficulty.EASY,
    marks: 2,
    stem: "DEMO Q10: The protocol that translates domain names to IP addresses is ______.",
    explanation: "DNS (Domain Name System) resolves domain names to IP addresses.",
    answerKeyJson: { accepted: ["DNS", "Domain Name System"], caseSensitive: false },
  },
  {
    key: "DEMO-Q11",
    course: "c1",
    topic: "t1",
    type: QuestionType.NUMERIC,
    difficulty: Difficulty.MEDIUM,
    marks: 2,
    stem: "DEMO Q11: How many usable host IPv4 addresses exist in a /24 subnet?",
    explanation: "2^(32-24) - 2 = 256 - 2 = 254 usable host addresses.",
    answerKeyJson: { value: 254, tolerance: 0 },
  },
  {
    key: "DEMO-Q12",
    course: "c1",
    topic: "t1",
    type: QuestionType.SHORT_ANSWER,
    difficulty: Difficulty.MEDIUM,
    marks: 4,
    stem: "DEMO Q12: Briefly explain the difference between a hub and a switch.",
    explanation:
      "A hub broadcasts frames to all ports; a switch learns MAC addresses and forwards only to the destination port.",
    answerKeyJson: { rubric: "Mention broadcast vs MAC-based forwarding." },
  },
  {
    key: "DEMO-Q13",
    course: "c2",
    topic: "t2",
    type: QuestionType.SINGLE_CHOICE,
    difficulty: Difficulty.EASY,
    marks: 2,
    stem: "DEMO Q13: Which SQL clause filters rows returned by a SELECT query?",
    explanation: "The WHERE clause filters rows before grouping or output.",
    options: [
      { optionKey: "A", text: "WHERE", isCorrect: true },
      { optionKey: "B", text: "ORDER BY", isCorrect: false },
      { optionKey: "C", text: "GROUP BY", isCorrect: false },
      { optionKey: "D", text: "INSERT", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q14",
    course: "c2",
    topic: "t2",
    type: QuestionType.SINGLE_CHOICE,
    difficulty: Difficulty.MEDIUM,
    marks: 2,
    stem: "DEMO Q14: Which constraint uniquely identifies every row in a table?",
    explanation: "A PRIMARY KEY enforces uniqueness and NOT NULL for every row.",
    options: [
      { optionKey: "A", text: "FOREIGN KEY", isCorrect: false },
      { optionKey: "B", text: "CHECK", isCorrect: false },
      { optionKey: "C", text: "PRIMARY KEY", isCorrect: true },
      { optionKey: "D", text: "DEFAULT", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q15",
    course: "c2",
    topic: "t2",
    type: QuestionType.MULTIPLE_CHOICE,
    difficulty: Difficulty.MEDIUM,
    marks: 3,
    stem: "DEMO Q15: Select all properties represented by the ACID acronym.",
    explanation: "ACID stands for Atomicity, Consistency, Isolation, Durability.",
    options: [
      { optionKey: "A", text: "Atomicity", isCorrect: true, weight: 0.25 },
      { optionKey: "B", text: "Consistency", isCorrect: true, weight: 0.25 },
      { optionKey: "C", text: "Isolation", isCorrect: true, weight: 0.25 },
      { optionKey: "D", text: "Durability", isCorrect: true, weight: 0.25 },
    ],
  },
  {
    key: "DEMO-Q16",
    course: "c2",
    topic: "t2",
    type: QuestionType.TRUE_FALSE,
    difficulty: Difficulty.EASY,
    marks: 1,
    stem: "DEMO Q16: A foreign key may reference a primary key in another table.",
    explanation: "Foreign keys link child rows to a primary or unique key in the parent table.",
    options: [
      { optionKey: "T", text: "True", isCorrect: true },
      { optionKey: "F", text: "False", isCorrect: false },
    ],
  },
  {
    key: "DEMO-Q17",
    course: "c2",
    topic: "t2",
    type: QuestionType.FILL_IN_BLANK,
    difficulty: Difficulty.EASY,
    marks: 2,
    stem: "DEMO Q17: The SQL command used to permanently remove a table and its schema is ______ TABLE.",
    explanation: "DROP TABLE removes the table definition and all stored rows.",
    answerKeyJson: { accepted: ["DROP"], caseSensitive: false },
  },
  {
    key: "DEMO-Q18",
    course: "c2",
    topic: "t2",
    type: QuestionType.NUMERIC,
    difficulty: Difficulty.MEDIUM,
    marks: 2,
    stem: "DEMO Q18: In standard relational normalization, how many normal forms are required to reach 3NF (inclusive)?",
    explanation: "1NF, 2NF, and 3NF = 3 normal forms.",
    answerKeyJson: { value: 3, tolerance: 0 },
  },
  {
    key: "DEMO-Q19",
    course: "c2",
    topic: "t2",
    type: QuestionType.SHORT_ANSWER,
    difficulty: Difficulty.HARD,
    marks: 4,
    stem: "DEMO Q19: Why should a database index be added to frequently queried foreign keys?",
    explanation: "Indexes speed up JOINs, WHERE lookups, and cascading referential checks.",
    answerKeyJson: { rubric: "Explain faster lookups/joins and avoiding sequential scans." },
  },
  {
    key: "DEMO-Q20",
    course: "c2",
    topic: "t2",
    type: QuestionType.ESSAY,
    difficulty: Difficulty.HARD,
    marks: 6,
    stem: "DEMO Q20: Explain how transactions protect data integrity in an online exam system.",
    explanation:
      "Transactions guarantee all-or-nothing writes during exam submission, grading, and attempt creation.",
    answerKeyJson: {
      rubric: "Cover atomicity, concurrent double-submit safety, and rollback on failure.",
    },
  },
];

async function main() {
  console.log(`[seed-demo] Running safely on localhost DB "${dbUrl.pathname.slice(1)}"...`);

  const ictDept = await prisma.department.findUnique({ where: { code: "ICT" } });
  if (!ictDept) {
    throw new Error("ICT department not found. Run `pnpm db:seed` first.");
  }

  const term = await prisma.term.findFirst({
    where: { isCurrent: true, archivedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!term) {
    throw new Error("No current term found. Run `pnpm db:seed` first.");
  }

  // Hash demo passwords once each (Argon2id)
  const [superHash, adminHash, headHash, teachHash, studentHash] = await Promise.all([
    hashArgon2id("DemoSuper#2026"),
    hashArgon2id("DemoAdmin#2026"),
    hashArgon2id("DemoHead#2026"),
    hashArgon2id("DemoTeach#2026"),
    hashArgon2id("DemoStudent#2026"),
  ]);

  // 1. Staff accounts (demo emails only — never touches non-demo users)
  await prisma.user.upsert({
    where: { email: "superadmin@demo.example.com" },
    update: { passwordHash: superHash, mustChangePassword: false, status: UserStatus.ACTIVE },
    create: {
      role: Role.SUPERADMIN,
      email: "superadmin@demo.example.com",
      fullName: "DEMO Super Administrator",
      passwordHash: superHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@demo.example.com" },
    update: { passwordHash: adminHash, mustChangePassword: false, status: UserStatus.ACTIVE },
    create: {
      role: Role.ADMIN,
      email: "admin@demo.example.com",
      fullName: "DEMO Administrator",
      passwordHash: adminHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });

  const headUser = await prisma.user.upsert({
    where: { email: "head.ict@demo.example.com" },
    update: {
      passwordHash: headHash,
      mustChangePassword: false,
      status: UserStatus.ACTIVE,
      departmentId: ictDept.id,
    },
    create: {
      role: Role.DEPT_HEAD,
      email: "head.ict@demo.example.com",
      fullName: "DEMO ICT Department Head",
      passwordHash: headHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      departmentId: ictDept.id,
    },
  });

  const instructorUser = await prisma.user.upsert({
    where: { email: "instructor@demo.example.com" },
    update: {
      passwordHash: teachHash,
      mustChangePassword: false,
      status: UserStatus.ACTIVE,
      departmentId: ictDept.id,
    },
    create: {
      role: Role.INSTRUCTOR,
      email: "instructor@demo.example.com",
      fullName: "DEMO ICT Instructor",
      passwordHash: teachHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      departmentId: ictDept.id,
    },
  });

  // 2. 20 Demo students (DEMO-ICT-001 .. DEMO-ICT-020)
  const demoStudents: Array<{ id: string; studentId: string | null }> = [];
  for (let i = 1; i <= 20; i++) {
    const code = `DEMO-ICT-${String(i).padStart(3, "0")}`;
    const student = await prisma.user.upsert({
      where: { studentId: code },
      update: {
        passwordHash: studentHash,
        mustChangePassword: false,
        status: UserStatus.ACTIVE,
        departmentId: ictDept.id,
      },
      create: {
        role: Role.STUDENT,
        studentId: code,
        fullName: `DEMO Student ${String(i).padStart(2, "0")}`,
        passwordHash: studentHash,
        status: UserStatus.ACTIVE,
        mustChangePassword: false,
        departmentId: ictDept.id,
      },
      select: { id: true, studentId: true },
    });
    demoStudents.push(student);
  }

  // 3. Program, Level, 2 Courses, 2 Sections
  const program = await prisma.program.upsert({
    where: { code: "DEMO-ICT-PROG" },
    update: {},
    create: {
      departmentId: ictDept.id,
      code: "DEMO-ICT-PROG",
      name: "DEMO ICT Systems Development",
    },
  });

  const level = await prisma.level.upsert({
    where: { programId_rank: { programId: program.id, rank: 4 } },
    update: {},
    create: {
      programId: program.id,
      name: "DEMO Level IV",
      rank: 4,
    },
  });

  const course1 = await prisma.course.upsert({
    where: { code: "DEMO-ICT-101" },
    update: {},
    create: {
      departmentId: ictDept.id,
      programId: program.id,
      code: "DEMO-ICT-101",
      title: "DEMO Computer Networking Basics",
      description: "Sample ICT networking course created by seed-demo.",
      creditHours: 3,
    },
  });

  const course2 = await prisma.course.upsert({
    where: { code: "DEMO-ICT-102" },
    update: {},
    create: {
      departmentId: ictDept.id,
      programId: program.id,
      code: "DEMO-ICT-102",
      title: "DEMO Database Fundamentals",
      description: "Sample ICT database course created by seed-demo.",
      creditHours: 3,
    },
  });

  const section1 = await prisma.section.upsert({
    where: {
      courseId_termId_code: { courseId: course1.id, termId: term.id, code: "DEMO-SEC-A" },
    },
    update: {},
    create: {
      courseId: course1.id,
      termId: term.id,
      levelId: level.id,
      code: "DEMO-SEC-A",
      name: "DEMO Networking Section A",
      capacity: 40,
    },
  });

  const section2 = await prisma.section.upsert({
    where: {
      courseId_termId_code: { courseId: course2.id, termId: term.id, code: "DEMO-SEC-B" },
    },
    update: {},
    create: {
      courseId: course2.id,
      termId: term.id,
      levelId: level.id,
      code: "DEMO-SEC-B",
      name: "DEMO Database Section B",
      capacity: 40,
    },
  });

  // 4. Teaching assignments & Enrollments
  for (const section of [section1, section2]) {
    await prisma.teachingAssignment.upsert({
      where: {
        instructorId_sectionId: { instructorId: instructorUser.id, sectionId: section.id },
      },
      update: {},
      create: {
        instructorId: instructorUser.id,
        sectionId: section.id,
        isPrimary: true,
      },
    });

    for (const student of demoStudents) {
      await prisma.enrollment.upsert({
        where: {
          studentId_sectionId: { studentId: student.id, sectionId: section.id },
        },
        update: {},
        create: {
          studentId: student.id,
          sectionId: section.id,
        },
      });
    }
  }

  // 5. Topics & 20 mixed-type questions
  const topic1 = await prisma.topic.upsert({
    where: { courseId_name: { courseId: course1.id, name: "DEMO Networking Core" } },
    update: {},
    create: { courseId: course1.id, name: "DEMO Networking Core", sortOrder: 1 },
  });

  const topic2 = await prisma.topic.upsert({
    where: { courseId_name: { courseId: course2.id, name: "DEMO Relational Databases" } },
    update: {},
    create: { courseId: course2.id, name: "DEMO Relational Databases", sortOrder: 1 },
  });

  const questionRefs: Array<{
    questionId: string;
    versionId: string;
    course: "c1" | "c2";
  }> = [];

  for (const qDef of DEMO_QUESTIONS) {
    const courseId = qDef.course === "c1" ? course1.id : course2.id;
    const topicId = qDef.topic === "t1" ? topic1.id : topic2.id;

    // Locate existing demo question safely by unique stem + course
    const existingVersion = await prisma.questionVersion.findFirst({
      where: {
        stem: qDef.stem,
        question: { courseId, authorId: instructorUser.id },
      },
      select: { id: true, questionId: true },
    });

    if (existingVersion) {
      questionRefs.push({
        questionId: existingVersion.questionId,
        versionId: existingVersion.id,
        course: qDef.course,
      });
      continue;
    }

    const question = await prisma.question.create({
      data: {
        courseId,
        topicId,
        authorId: instructorUser.id,
        type: qDef.type,
        difficulty: qDef.difficulty,
        currentVersionNo: 1,
      },
      select: { id: true },
    });

    const version = await prisma.questionVersion.create({
      data: {
        questionId: question.id,
        versionNo: 1,
        stem: qDef.stem,
        explanation: qDef.explanation,
        marks: qDef.marks,
        ...(qDef.answerKeyJson ? { answerKeyJson: qDef.answerKeyJson } : {}),
        ...(qDef.options
          ? {
              options: {
                create: qDef.options.map((opt, idx) => ({
                  optionKey: opt.optionKey,
                  text: opt.text,
                  isCorrect: opt.isCorrect,
                  weight: opt.weight ?? 0,
                  matchTarget: opt.matchTarget ?? null,
                  sortOrder: idx + 1,
                })),
              },
            }
          : {}),
      },
      select: { id: true },
    });

    questionRefs.push({
      questionId: question.id,
      versionId: version.id,
      course: qDef.course,
    });
  }

  // 6. Three demo quizzes: DRAFT, SUBMITTED, PUBLISHED (currently open)
  const now = Date.now();
  const c1Questions = questionRefs.filter((q) => q.course === "c1");
  const c2Questions = questionRefs.filter((q) => q.course === "c2");

  async function ensureQuiz(params: {
    courseId: string;
    sectionId: string;
    title: string;
    status: QuizStatus;
    openOffsetMs: number;
    closeOffsetMs: number;
    durationMinutes: number;
    questions: Array<{ questionId: string; versionId: string }>;
  }) {
    const existing = await prisma.quiz.findFirst({
      where: { courseId: params.courseId, title: params.title, creatorId: instructorUser.id },
      select: { id: true },
    });
    if (existing) {
      return existing.id;
    }

    const quiz = await prisma.quiz.create({
      data: {
        courseId: params.courseId,
        creatorId: instructorUser.id,
        title: params.title,
        instructions: "DEMO quiz for testing and review only.",
        status: params.status,
        openAt: new Date(now + params.openOffsetMs),
        closeAt: new Date(now + params.closeOffsetMs),
        durationMinutes: params.durationMinutes,
        maxAttempts: 2,
        passMarkPercent: 50,
        questions: {
          create: params.questions.map((q, idx) => ({
            questionId: q.questionId,
            questionVersionId: q.versionId,
            sortOrder: idx + 1,
          })),
        },
        assignments: {
          create: { sectionId: params.sectionId },
        },
      },
      select: { id: true },
    });

    if (params.status === QuizStatus.SUBMITTED || params.status === QuizStatus.PUBLISHED) {
      await prisma.quizApproval.create({
        data: {
          quizId: quiz.id,
          reviewerId: headUser.id,
          decision:
            params.status === QuizStatus.PUBLISHED ? QuizStatus.PUBLISHED : QuizStatus.SUBMITTED,
          comment: "DEMO workflow record",
        },
      });
    }

    return quiz.id;
  }

  await ensureQuiz({
    courseId: course1.id,
    sectionId: section1.id,
    title: "DEMO Quiz 1 — Networking Draft",
    status: QuizStatus.DRAFT,
    openOffsetMs: 24 * 3600_000,
    closeOffsetMs: 7 * 24 * 3600_000,
    durationMinutes: 30,
    questions: c1Questions.slice(0, 6),
  });

  await ensureQuiz({
    courseId: course2.id,
    sectionId: section2.id,
    title: "DEMO Quiz 2 — Database Review",
    status: QuizStatus.SUBMITTED,
    openOffsetMs: 12 * 3600_000,
    closeOffsetMs: 7 * 24 * 3600_000,
    durationMinutes: 30,
    questions: c2Questions,
  });

  await ensureQuiz({
    courseId: course1.id,
    sectionId: section1.id,
    title: "DEMO Quiz 3 — ICT Midterm (Open)",
    status: QuizStatus.PUBLISHED,
    openOffsetMs: -3600_000,
    closeOffsetMs: 7 * 24 * 3600_000,
    durationMinutes: 45,
    questions: c1Questions,
  });

  console.log("[seed-demo] Completed safely.");
}

main()
  .catch((error) => {
    console.error("[seed-demo] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
