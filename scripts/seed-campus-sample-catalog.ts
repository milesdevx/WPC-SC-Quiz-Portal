/**
 * Opt-in script to seed editable sample catalogs for:
 *   - Satellite Campus -> Degree (5 sample departments, 9 study programs, Year I-V)
 *   - Main Campus -> TVET (8 sample departments, 16 occupational programs, Level I-V)
 *
 * Safe and idempotent: never deletes or overwrites existing user data, quizzes, or attempts.
 * Run with: pnpm exec tsx scripts/seed-campus-sample-catalog.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  DEGREE_ACADEMIC_YEARS,
  SAMPLE_MAIN_TVET_CATALOG,
  SAMPLE_SATELLITE_DEGREE_CATALOG,
  TVET_LEVELS,
} from "../src/lib/constants";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function seedCatalog(opts: {
  campusCode: string;
  divisionCode: string;
  catalog: ReadonlyArray<{
    code: string;
    name: string;
    colorHex: string;
    programs: ReadonlyArray<{ code: string; name: string; maxRank: number }>;
  }>;
  levels: ReadonlyArray<{ rank: number; name: string; kind: "ACADEMIC_YEAR" | "TVET_LEVEL" }>;
}) {
  const campus = await prisma.campus.findUnique({ where: { code: opts.campusCode } });
  const division = await prisma.academicDivision.findUnique({ where: { code: opts.divisionCode } });
  if (!campus || !division) {
    throw new Error(
      `Missing campus (${opts.campusCode}) or division (${opts.divisionCode}). Run pnpm db:seed first.`,
    );
  }

  await prisma.campusAcademicDivision.upsert({
    where: { campusId_divisionId: { campusId: campus.id, divisionId: division.id } },
    update: { isEnabled: true },
    create: { campusId: campus.id, divisionId: division.id, isEnabled: true },
  });

  for (const deptDef of opts.catalog) {
    const dept = await prisma.department.upsert({
      where: { code: deptDef.code },
      update: {
        name: deptDef.name,
        colorHex: deptDef.colorHex,
        divisionId: division.id,
        campusId: campus.id,
      },
      create: {
        code: deptDef.code,
        name: deptDef.name,
        nameAm: null,
        colorHex: deptDef.colorHex,
        divisionId: division.id,
        campusId: campus.id,
      },
    });

    for (const progDef of deptDef.programs) {
      const program = await prisma.program.upsert({
        where: { code: progDef.code },
        update: {
          name: progDef.name,
          divisionId: division.id,
          campusId: campus.id,
          departmentId: dept.id,
        },
        create: {
          code: progDef.code,
          name: progDef.name,
          nameAm: null,
          divisionId: division.id,
          campusId: campus.id,
          departmentId: dept.id,
        },
      });

      for (const lvl of opts.levels.filter((l) => l.rank <= progDef.maxRank)) {
        await prisma.level.upsert({
          where: { programId_rank: { programId: program.id, rank: lvl.rank } },
          update: { name: lvl.name, kind: lvl.kind },
          create: {
            programId: program.id,
            rank: lvl.rank,
            name: lvl.name,
            kind: lvl.kind,
          },
        });
      }
    }
  }
}

async function main() {
  console.log("[sample-catalog] Seeding Satellite Campus -> Degree editable sample catalog...");
  await seedCatalog({
    campusCode: "SATELLITE",
    divisionCode: "DEGREE",
    catalog: SAMPLE_SATELLITE_DEGREE_CATALOG,
    levels: DEGREE_ACADEMIC_YEARS,
  });

  console.log("[sample-catalog] Seeding Main Campus -> TVET editable sample catalog...");
  await seedCatalog({
    campusCode: "MAIN",
    divisionCode: "DIPLOMA",
    catalog: SAMPLE_MAIN_TVET_CATALOG,
    levels: TVET_LEVELS,
  });

  console.log("[sample-catalog] Done. All records are editable sample data.");
}

main()
  .catch((error) => {
    console.error("[sample-catalog] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
