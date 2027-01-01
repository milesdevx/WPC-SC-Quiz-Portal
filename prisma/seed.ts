import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  DEFAULT_SYSTEM_SETTINGS,
  INITIAL_CAMPUS_STRUCTURES,
  INITIAL_CAMPUSES,
  INITIAL_DEGREE_DEPARTMENTS,
  INITIAL_DEPARTMENTS,
  INITIAL_DIVISIONS,
} from "../src/lib/constants";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run seed");
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("[seed] Seeding WPTC-SC academic divisions...");
  const divisionByCode = new Map<string, string>();
  for (const div of INITIAL_DIVISIONS) {
    const saved = await prisma.academicDivision.upsert({
      where: { code: div.code },
      update: {
        shortName: div.shortName,
        name: div.name,
        nameAm: div.nameAm,
        academicLevel: div.academicLevel,
        description: div.description,
      },
      create: {
        code: div.code,
        shortName: div.shortName,
        name: div.name,
        nameAm: div.nameAm,
        academicLevel: div.academicLevel,
        description: div.description,
      },
      select: { id: true, code: true },
    });
    divisionByCode.set(saved.code, saved.id);
  }

  console.log("[seed] Seeding WPTC-SC campuses...");
  const campusByCode = new Map<string, string>();
  for (const campus of INITIAL_CAMPUSES) {
    const divId = divisionByCode.get(campus.divisionCode);
    if (!divId) continue;
    const saved = await prisma.campus.upsert({
      where: { code: campus.code },
      update: {
        divisionId: divId,
        name: campus.name,
        nameAm: campus.nameAm,
        location: campus.location,
      },
      create: {
        divisionId: divId,
        code: campus.code,
        name: campus.name,
        nameAm: campus.nameAm,
        location: campus.location,
      },
      select: { id: true, code: true },
    });
    campusByCode.set(saved.code, saved.id);
  }

  console.log("[seed] Seeding campus academic structure offerings...");
  for (const offering of INITIAL_CAMPUS_STRUCTURES) {
    const campusId = campusByCode.get(offering.campusCode);
    const divisionId = divisionByCode.get(offering.divisionCode);
    if (!campusId || !divisionId) continue;
    await prisma.campusAcademicDivision.upsert({
      where: { campusId_divisionId: { campusId, divisionId } },
      update: {},
      create: {
        campusId,
        divisionId,
        isEnabled: offering.isEnabled,
      },
    });
  }

  const diplomaDivisionId = divisionByCode.get("DIPLOMA") ?? null;
  const mainCampusId = campusByCode.get("MAIN") ?? null;

  console.log("[seed] Seeding Diploma (Main Campus) departments...");
  for (const dept of INITIAL_DEPARTMENTS) {
    await prisma.department.upsert({
      where: { code: dept.code },
      update: {
        name: dept.name,
        nameAm: dept.nameAm,
        colorHex: dept.colorHex,
        divisionId: diplomaDivisionId,
        campusId: mainCampusId,
      },
      create: {
        code: dept.code,
        name: dept.name,
        nameAm: dept.nameAm,
        colorHex: dept.colorHex,
        divisionId: diplomaDivisionId,
        campusId: mainCampusId,
      },
    });
  }

  const degreeDivisionId = divisionByCode.get("DEGREE") ?? null;
  const satelliteCampusId = campusByCode.get("SATELLITE") ?? null;

  console.log("[seed] Seeding Degree (Satellite Campus) departments...");
  for (const dept of INITIAL_DEGREE_DEPARTMENTS) {
    await prisma.department.upsert({
      where: { code: dept.code },
      update: {
        name: dept.name,
        nameAm: null,
        colorHex: dept.colorHex,
        divisionId: degreeDivisionId,
        campusId: satelliteCampusId,
      },
      create: {
        code: dept.code,
        name: dept.name,
        nameAm: null,
        colorHex: dept.colorHex,
        divisionId: degreeDivisionId,
        campusId: satelliteCampusId,
      },
    });
  }

  console.log("[seed] Seeding system settings...");
  const settingsEntries = [
    {
      key: "registration.self_enabled",
      valueJson: DEFAULT_SYSTEM_SETTINGS.selfRegistrationEnabled,
      description: "Allow students to self-register when enabled by SUPERADMIN.",
    },
    {
      key: "exam.grace_seconds",
      valueJson: DEFAULT_SYSTEM_SETTINGS.examGraceSeconds,
      description: "Server-side network delay allowance after attempt deadline.",
    },
    {
      key: "security.login_max_failed_attempts",
      valueJson: DEFAULT_SYSTEM_SETTINGS.loginMaxFailedAttempts,
      description: "Failed attempts before temporary account lockout.",
    },
    {
      key: "security.login_lockout_minutes",
      valueJson: DEFAULT_SYSTEM_SETTINGS.loginLockoutMinutes,
      description: "Temporary lockout duration in minutes.",
    },
    {
      key: "locale.default",
      valueJson: DEFAULT_SYSTEM_SETTINGS.defaultLocale,
      description: "Default UI language (en or am).",
    },
    {
      key: "locale.timezone",
      valueJson: DEFAULT_SYSTEM_SETTINGS.timezone,
      description: "Default display timezone.",
    },
  ];

  for (const entry of settingsEntries) {
    await prisma.setting.upsert({
      where: { key: entry.key },
      update: { description: entry.description },
      create: {
        key: entry.key,
        valueJson: entry.valueJson,
        description: entry.description,
      },
    });
  }

  console.log("[seed] Seeding current academic term...");
  await prisma.term.upsert({
    where: { code: "2026-S1" },
    update: {},
    create: {
      code: "2026-S1",
      name: "2026/27 Semester 1",
      nameAm: "2019 ዓ.ም ሴሚስተር 1",
      startDate: new Date("2026-09-14T00:00:00.000Z"),
      endDate: new Date("2027-01-31T23:59:59.000Z"),
      isCurrent: true,
    },
  });

  console.log("[seed] Completed successfully.");
  console.log("[seed] Note: create the first SUPERADMIN via `pnpm db:create-superadmin`.");
}

main()
  .catch((error) => {
    console.error("[seed] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
