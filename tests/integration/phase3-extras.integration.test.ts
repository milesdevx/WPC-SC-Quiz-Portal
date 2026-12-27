import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role, UserStatus } from "@/generated/prisma/client";
import { hashPassword } from "@/lib/auth/password";
import { createPrismaClient } from "@/lib/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 3 extras: 500-user batch import, Amharic, roster", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  const prefix = `BULK_${suffix}_`;
  let deptId = "";
  let termId = "";
  let courseId = "";
  let sectionId = "";
  let instructorId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const dept = await prisma.department.create({
      data: { code: `EX_${suffix}`, name: "Bulk Test Dept", colorHex: "#1b528c" },
    });
    deptId = dept.id;

    const term = await prisma.term.create({
      data: {
        code: `EX_${suffix}`,
        name: "Bulk Term",
        startDate: new Date("2026-09-01T00:00:00Z"),
        endDate: new Date("2027-01-31T00:00:00Z"),
      },
    });
    termId = term.id;

    const course = await prisma.course.create({
      data: { departmentId: deptId, code: `EX_${suffix}`, title: "Bulk Course" },
    });
    courseId = course.id;

    const section = await prisma.section.create({
      data: { courseId, termId, code: "S1", name: "Section 1" },
    });
    sectionId = section.id;

    const inst = await prisma.user.create({
      data: {
        role: Role.INSTRUCTOR,
        email: `ex_inst_${suffix}@test.local`,
        fullName: "Instructor Test",
        passwordHash: "hash-not-used",
        departmentId: deptId,
        status: UserStatus.ACTIVE,
      },
    });
    instructorId = inst.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.teachingAssignment.deleteMany({ where: { sectionId } });
    await prisma.enrollment.deleteMany({ where: { sectionId } });
    await prisma.user.deleteMany({ where: { studentId: { startsWith: prefix } } });
    if (instructorId) await prisma.user.deleteMany({ where: { id: instructorId } });
    if (sectionId) await prisma.section.deleteMany({ where: { id: sectionId } });
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    if (termId) await prisma.term.deleteMany({ where: { id: termId } });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    await prisma.$disconnect();
  });

  it("imports 500 users (including Amharic names) in one transaction without timeout", async () => {
    if (!prisma) return;
    const sharedPrecomputedHash = await hashPassword("TempHash2026");
    const rows = Array.from({ length: 500 }, (_, i) => ({
      fullName: i === 0 ? "አበበ ከበደ" : `Imported Student ${i + 1}`,
      role: Role.STUDENT,
      studentId: `${prefix}${String(i + 1).padStart(4, "0")}`,
      departmentId: deptId,
      passwordHash: sharedPrecomputedHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
    }));

    const started = Date.now();
    await prisma.$transaction(
      async (tx) => {
        await tx.user.createMany({ data: rows });
      },
      { timeout: 30_000 },
    );
    const elapsedMs = Date.now() - started;
    console.log(`[bench] 500-user batched createMany transaction took ${elapsedMs}ms`);

    const count = await prisma.user.count({ where: { studentId: { startsWith: prefix } } });
    expect(count).toBe(500);
    expect(elapsedMs).toBeLessThan(15_000);

    const amharicUser = await prisma.user.findUnique({
      where: { studentId: `${prefix}0001` },
    });
    expect(amharicUser?.fullName).toBe("አበበ ከበደ");

    // Verify enrollment & instructor assignment
    const enrollResult = await prisma.enrollment.create({
      data: { studentId: amharicUser?.id ?? "", sectionId },
    });
    expect(enrollResult.sectionId).toBe(sectionId);

    const teachAssign = await prisma.teachingAssignment.create({
      data: { instructorId, sectionId, isPrimary: true },
    });
    expect(teachAssign.instructorId).toBe(instructorId);
  });
});
