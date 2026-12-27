import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role, UserStatus } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { DEFAULT_SYSTEM_SETTINGS, INITIAL_DEPARTMENTS } from "../src/lib/constants";

const testUrlRaw = process.env.TEST_DATABASE_URL;
if (!testUrlRaw) {
  throw new Error("TEST_DATABASE_URL is required (never run E2E seed against DATABASE_URL).");
}
const parsed = new URL(testUrlRaw);
const dbName = parsed.pathname.slice(1);
if (!dbName.endsWith("_test")) {
  throw new Error(
    `Refusing to seed non-test database "${dbName}". Database name must end with _test.`,
  );
}

const studentId = process.env.E2E_STUDENT_ID ?? "E2E/2026/001";
const studentPassword = process.env.E2E_STUDENT_PASSWORD ?? "E2eStudentPass2026";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "e2e-admin@test.local";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "E2eAdminPass2026";
const instructorEmail = process.env.E2E_INSTRUCTOR_EMAIL ?? "e2e-instructor@test.local";
const instructorPassword = process.env.E2E_INSTRUCTOR_PASSWORD ?? "E2eInstructorPass2026";
const headEmail = process.env.E2E_HEAD_EMAIL ?? "e2e-head@test.local";
const headPassword = process.env.E2E_HEAD_PASSWORD ?? "E2eHeadPass2026";

const adapter = new PrismaPg({ connectionString: testUrlRaw });
const prisma = new PrismaClient({ adapter });

async function main() {
  for (const dept of INITIAL_DEPARTMENTS) {
    await prisma.department.upsert({
      where: { code: dept.code },
      update: { name: dept.name, nameAm: dept.nameAm, colorHex: dept.colorHex },
      create: { code: dept.code, name: dept.name, nameAm: dept.nameAm, colorHex: dept.colorHex },
    });
  }

  await prisma.setting.upsert({
    where: { key: "registration.self_enabled" },
    update: { valueJson: DEFAULT_SYSTEM_SETTINGS.selfRegistrationEnabled },
    create: {
      key: "registration.self_enabled",
      valueJson: DEFAULT_SYSTEM_SETTINGS.selfRegistrationEnabled,
      description: "Allow students to self-register when enabled by SUPERADMIN.",
    },
  });

  const ict = await prisma.department.findUniqueOrThrow({ where: { code: "ICT" } });
  const studentHash = await hashPassword(studentPassword);
  const adminHash = await hashPassword(adminPassword);
  const instructorHash = await hashPassword(instructorPassword);

  const term = await prisma.term.upsert({
    where: { code: "E2E-TERM" },
    update: {},
    create: {
      code: "E2E-TERM",
      name: "E2E Term",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2027-01-31T00:00:00Z"),
      isCurrent: true,
    },
  });

  const course = await prisma.course.upsert({
    where: { code: "E2E-ICT101" },
    update: {},
    create: {
      departmentId: ict.id,
      code: "E2E-ICT101",
      title: "E2E Networking Basics",
      creditHours: 3,
    },
  });

  const section = await prisma.section.upsert({
    where: { courseId_termId_code: { courseId: course.id, termId: term.id, code: "SEC-A" } },
    update: {},
    create: {
      courseId: course.id,
      termId: term.id,
      code: "SEC-A",
      name: "Section A",
    },
  });

  const instructor = await prisma.user.upsert({
    where: { email: instructorEmail },
    update: {
      passwordHash: instructorHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
      departmentId: ict.id,
    },
    create: {
      role: Role.INSTRUCTOR,
      email: instructorEmail,
      employeeId: "E2E-EMP-001",
      fullName: "E2E Test Instructor",
      passwordHash: instructorHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      departmentId: ict.id,
    },
  });

  await prisma.teachingAssignment.upsert({
    where: { instructorId_sectionId: { instructorId: instructor.id, sectionId: section.id } },
    update: {},
    create: { instructorId: instructor.id, sectionId: section.id, isPrimary: true },
  });

  const headHash = await hashPassword(headPassword);
  await prisma.user.upsert({
    where: { email: headEmail },
    update: {
      passwordHash: headHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
      departmentId: ict.id,
    },
    create: {
      role: Role.DEPT_HEAD,
      email: headEmail,
      employeeId: "E2E-HEAD-001",
      fullName: "E2E Test Dept Head",
      passwordHash: headHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      departmentId: ict.id,
    },
  });

  const e2eStudent = await prisma.user.findUnique({ where: { studentId } });
  if (e2eStudent) {
    await prisma.enrollment.upsert({
      where: { studentId_sectionId: { studentId: e2eStudent.id, sectionId: section.id } },
      update: {},
      create: { studentId: e2eStudent.id, sectionId: section.id },
    });
  }

  await prisma.user.upsert({
    where: { studentId },
    update: {
      passwordHash: studentHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
      departmentId: ict.id,
    },
    create: {
      role: Role.STUDENT,
      studentId,
      email: "e2e-student@test.local",
      fullName: "E2E Test Student",
      passwordHash: studentHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      departmentId: ict.id,
    },
  });

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash: adminHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
    },
    create: {
      role: Role.ADMIN,
      email: adminEmail,
      fullName: "E2E Test Admin",
      passwordHash: adminHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });

  console.log(`[e2e-seed] Seeded test users safely in "${dbName}" only.`);
}

main()
  .catch((error) => {
    console.error("[e2e-seed] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
