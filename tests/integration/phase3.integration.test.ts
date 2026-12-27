import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role, UserStatus } from "@/generated/prisma/client";
import { hashPassword } from "@/lib/auth/password";
import { canAccessDepartment } from "@/lib/auth/permissions";
import { generateTemporaryPassword } from "@/lib/csv-import";
import { createPrismaClient } from "@/lib/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 3 PostgreSQL academic & user integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  let deptAId = "";
  let deptBId = "";
  let termId = "";
  let courseId = "";
  let sectionId = "";
  let pendingUserId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const deptA = await prisma.department.create({
      data: { code: `DA_${suffix}`, name: "Dept A", colorHex: "#1b528c" },
    });
    const deptB = await prisma.department.create({
      data: { code: `DB_${suffix}`, name: "Dept B", colorHex: "#a61c1c" },
    });
    deptAId = deptA.id;
    deptBId = deptB.id;

    const term = await prisma.term.create({
      data: {
        code: `T_${suffix}`,
        name: "Test Term",
        startDate: new Date("2026-09-01T00:00:00Z"),
        endDate: new Date("2027-01-31T00:00:00Z"),
        isCurrent: false,
      },
    });
    termId = term.id;

    const pwHash = await hashPassword(generateTemporaryPassword());
    const pendingUser = await prisma.user.create({
      data: {
        role: Role.STUDENT,
        studentId: `PEND_${suffix}`,
        fullName: "Pending Student",
        departmentId: deptAId,
        passwordHash: pwHash,
        status: UserStatus.PENDING_APPROVAL,
        mustChangePassword: true,
      },
    });
    pendingUserId = pendingUser.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (sectionId) await prisma.section.deleteMany({ where: { id: sectionId } });
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    if (pendingUserId) await prisma.user.deleteMany({ where: { id: pendingUserId } });
    if (termId) await prisma.term.deleteMany({ where: { id: termId } });
    if (deptAId || deptBId) {
      await prisma.department.deleteMany({
        where: { id: { in: [deptAId, deptBId].filter(Boolean) } },
      });
    }
    await prisma.$disconnect();
  });

  it("creates course and section scoped to a department", async () => {
    if (!prisma) return;
    const course = await prisma.course.create({
      data: {
        departmentId: deptAId,
        code: `ICT_${suffix}`,
        title: "Network Fundamentals",
        creditHours: 3,
      },
    });
    courseId = course.id;

    const section = await prisma.section.create({
      data: {
        courseId,
        termId,
        code: "SEC-A",
        name: "Section A",
      },
    });
    sectionId = section.id;

    expect(canAccessDepartment("DEPT_HEAD", deptAId, course.departmentId)).toBe(true);
    expect(canAccessDepartment("DEPT_HEAD", deptBId, course.departmentId)).toBe(false);
  });

  it("approves pending registration and forces temp password change", async () => {
    if (!prisma) return;
    const approved = await prisma.user.update({
      where: { id: pendingUserId },
      data: { status: UserStatus.ACTIVE },
    });
    expect(approved.status).toBe(UserStatus.ACTIVE);
    expect(approved.mustChangePassword).toBe(true);
  });
});
