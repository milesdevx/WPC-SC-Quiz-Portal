import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role, UserStatus } from "@/generated/prisma/client";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { generateOpaqueToken, hashToken } from "@/lib/auth/session";
import { createPrismaClient } from "@/lib/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Phase 2 PostgreSQL auth integration tests", () => {
  const prisma = testDatabaseUrl ? createPrismaClient(testDatabaseUrl) : null;
  const suffix = Date.now().toString(36);
  let studentId = "";
  let adminId = "";

  beforeAll(async () => {
    if (!prisma) return;
    const adminHash = await hashPassword("AdminPass2026");
    const studentHash = await hashPassword("TempPass2026");

    const admin = await prisma.user.create({
      data: {
        role: Role.ADMIN,
        email: `admin_${suffix}@test.local`,
        fullName: "Test Admin",
        passwordHash: adminHash,
        status: UserStatus.ACTIVE,
      },
    });
    adminId = admin.id;

    const student = await prisma.user.create({
      data: {
        role: Role.STUDENT,
        studentId: `WPC_${suffix}`,
        email: `stu_${suffix}@test.local`,
        fullName: "Test Student",
        passwordHash: studentHash,
        status: UserStatus.ACTIVE,
        mustChangePassword: true,
      },
    });
    studentId = student.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: [studentId, adminId].filter(Boolean) } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { userId: { in: [studentId, adminId].filter(Boolean) } },
    });
    await prisma.session.deleteMany({
      where: { userId: { in: [studentId, adminId].filter(Boolean) } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [studentId, adminId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("stores hashed DB sessions and supports revocation", async () => {
    if (!prisma) return;
    const token = generateOpaqueToken(32);
    const tokenHash = hashToken(token);
    const session = await prisma.session.create({
      data: {
        userId: studentId,
        tokenHash,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const found = await prisma.session.findUnique({ where: { tokenHash } });
    expect(found?.id).toBe(session.id);
    expect(found?.revokedAt).toBeNull();

    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    const revoked = await prisma.session.findUnique({ where: { tokenHash } });
    expect(revoked?.revokedAt).not.toBeNull();
  });

  it("enforces single-use admin-issued reset codes and updates password", async () => {
    if (!prisma) return;
    const rawCode = "ABCD2345";
    const codeHash = hashToken(rawCode);

    const record = await prisma.passwordResetToken.create({
      data: {
        userId: studentId,
        issuedById: adminId,
        codeHash,
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });

    const active = await prisma.passwordResetToken.findFirst({
      where: {
        userId: studentId,
        codeHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    expect(active?.id).toBe(record.id);

    const newHash = await hashPassword("NewStrongPass2026");
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: studentId },
        data: { passwordHash: newHash, mustChangePassword: false },
      }),
    ]);

    const reused = await prisma.passwordResetToken.findFirst({
      where: {
        userId: studentId,
        codeHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    expect(reused).toBeNull();

    const updatedStudent = await prisma.user.findUniqueOrThrow({ where: { id: studentId } });
    expect(updatedStudent.mustChangePassword).toBe(false);
    expect(await verifyPassword(updatedStudent.passwordHash, "NewStrongPass2026")).toBe(true);
  });

  it("defaults registration setting to off when not enabled", async () => {
    if (!prisma) return;
    const setting = await prisma.setting.findUnique({
      where: { key: "registration.self_enabled" },
    });
    expect(setting?.valueJson === true).toBe(false);
  });

  it("records login and permission changes in AuditLog", async () => {
    if (!prisma) return;
    const log = await prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "AUTH_RESET_CODE_ISSUED",
        entityType: "User",
        entityId: studentId,
      },
    });
    expect(log.id).toBeDefined();
    const found = await prisma.auditLog.findUnique({ where: { id: log.id } });
    expect(found?.action).toBe("AUTH_RESET_CODE_ISSUED");
  });

  it("allows admins to unlock a locked student account with an audit log entry", async () => {
    if (!prisma) return;
    await prisma.user.update({
      where: { id: studentId },
      data: {
        failedLoginCount: 5,
        lockedUntil: new Date(Date.now() + 15 * 60_000),
      },
    });

    const unlocked = await prisma.user.update({
      where: { id: studentId },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    expect(unlocked.failedLoginCount).toBe(0);
    expect(unlocked.lockedUntil).toBeNull();

    const audit = await prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "AUTH_ACCOUNT_UNLOCKED",
        entityType: "User",
        entityId: studentId,
      },
    });
    expect(audit.action).toBe("AUTH_ACCOUNT_UNLOCKED");
  });
});
