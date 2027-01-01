import { db } from "@/lib/db";

export const SELF_REGISTRATION_KEY = "registration.self_enabled";
export const ALLOWED_REGISTRATION_PROGRAMS_KEY = "registration.allowed_program_ids";
export const MAX_FAILED_ATTEMPTS_KEY = "security.login_max_failed_attempts";
export const LOCKOUT_MINUTES_KEY = "security.login_lockout_minutes";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAllowedProgramIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (UUID_REGEX.test(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      ids.push(trimmed);
    }
  }
  return ids;
}

/**
 * Prisma `where` filter matching programs that are active and available
 * for student enrollment (non-archived program and department, and active
 * campus / academic structure when assigned).
 */
export function activeProgramWhere() {
  return {
    archivedAt: null,
    department: { archivedAt: null },
    AND: [
      { OR: [{ divisionId: null }, { division: { archivedAt: null, isActive: true } }] },
      { OR: [{ campusId: null }, { campus: { archivedAt: null, isActive: true } }] },
    ],
  };
}

export interface SettingsProgramItem {
  id: string;
  code: string;
  name: string;
  campusId: string | null;
  campusName: string | null;
  divisionId: string | null;
  divisionCode: string | null;
  divisionName: string | null;
  departmentId: string;
  departmentName: string;
  levelCount: number;
  levelSummary: string | null;
}

export interface RegistrationProgramOption {
  id: string;
  code: string;
  name: string;
  campusId: string | null;
  campusName: string | null;
  divisionId: string | null;
  divisionCode: string | null;
  divisionName: string | null;
  departmentId: string;
  departmentName: string;
  levels: Array<{ id: string; name: string; rank: number; kind: string }>;
  terms: Array<{
    id: string;
    name: string;
    academicYear: string | null;
    semesterNumber: number | null;
    isCurrent: boolean;
  }>;
  sections: Array<{
    id: string;
    code: string;
    name: string;
    courseCode: string;
    courseTitle: string;
    termId: string;
    levelId: string | null;
  }>;
}

export async function isSelfRegistrationEnabled(): Promise<boolean> {
  const row = await db.setting.findUnique({
    where: { key: SELF_REGISTRATION_KEY },
    select: { valueJson: true },
  });
  return row?.valueJson === true;
}

export async function getAllowedRegistrationProgramIds(): Promise<string[]> {
  const row = await db.setting.findUnique({
    where: { key: ALLOWED_REGISTRATION_PROGRAMS_KEY },
    select: { valueJson: true },
  });
  return parseAllowedProgramIds(row?.valueJson);
}

export async function getActiveProgramsForSettings(): Promise<SettingsProgramItem[]> {
  const rows = await db.program.findMany({
    where: activeProgramWhere(),
    orderBy: [{ campus: { name: "asc" } }, { division: { code: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      campusId: true,
      divisionId: true,
      departmentId: true,
      campus: { select: { name: true } },
      division: { select: { code: true, shortName: true } },
      department: { select: { name: true } },
      levels: {
        where: { archivedAt: null },
        orderBy: { rank: "asc" },
        select: { name: true },
      },
    },
  });

  return rows.map((row) => {
    const levelNames = row.levels.map((l) => l.name);
    const levelSummary =
      levelNames.length === 0
        ? null
        : levelNames.length === 1
          ? (levelNames[0] ?? null)
          : `${levelNames[0]} – ${levelNames[levelNames.length - 1]}`;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      campusId: row.campusId,
      campusName: row.campus?.name ?? null,
      divisionId: row.divisionId,
      divisionCode: row.division?.code ?? null,
      divisionName: row.division?.shortName ?? null,
      departmentId: row.departmentId,
      departmentName: row.department.name,
      levelCount: levelNames.length,
      levelSummary,
    };
  });
}

export async function getAvailableRegistrationPrograms(): Promise<RegistrationProgramOption[]> {
  const allowedIds = await getAllowedRegistrationProgramIds();
  if (allowedIds.length === 0) return [];

  const [programs, terms] = await Promise.all([
    db.program.findMany({
      where: {
        id: { in: allowedIds },
        ...activeProgramWhere(),
      },
      orderBy: [{ campus: { name: "asc" } }, { division: { code: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        campusId: true,
        divisionId: true,
        departmentId: true,
        campus: { select: { name: true } },
        division: { select: { code: true, shortName: true } },
        department: { select: { name: true } },
        levels: {
          where: { archivedAt: null },
          orderBy: { rank: "asc" },
          select: { id: true, name: true, rank: true, kind: true },
        },
        courses: {
          where: { archivedAt: null },
          orderBy: { code: "asc" },
          select: {
            code: true,
            title: true,
            sections: {
              where: {
                archivedAt: null,
                term: { archivedAt: null },
              },
              orderBy: { code: "asc" },
              select: {
                id: true,
                code: true,
                name: true,
                termId: true,
                levelId: true,
              },
            },
          },
        },
      },
    }),
    db.term.findMany({
      where: { archivedAt: null },
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      select: {
        id: true,
        name: true,
        campusId: true,
        divisionId: true,
        academicYear: true,
        semesterNumber: true,
        isCurrent: true,
      },
    }),
  ]);

  return programs.map((program) => {
    const sections = program.courses.flatMap((course) =>
      course.sections.map((section) => ({
        id: section.id,
        code: section.code,
        name: section.name,
        courseCode: course.code,
        courseTitle: course.title,
        termId: section.termId,
        levelId: section.levelId,
      })),
    );
    const sectionTermIds = new Set(sections.map((s) => s.termId));
    const matchingTerms = terms
      .filter((term) => {
        if (sectionTermIds.has(term.id)) return true;
        const campusMatches =
          !term.campusId || !program.campusId || term.campusId === program.campusId;
        const divisionMatches =
          !term.divisionId || !program.divisionId || term.divisionId === program.divisionId;
        return campusMatches && divisionMatches;
      })
      .map((term) => ({
        id: term.id,
        name: term.name,
        academicYear: term.academicYear,
        semesterNumber: term.semesterNumber,
        isCurrent: term.isCurrent,
      }));

    return {
      id: program.id,
      code: program.code,
      name: program.name,
      campusId: program.campusId,
      campusName: program.campus?.name ?? null,
      divisionId: program.divisionId,
      divisionCode: program.division?.code ?? null,
      divisionName: program.division?.shortName ?? null,
      departmentId: program.departmentId,
      departmentName: program.department.name,
      levels: program.levels,
      terms: matchingTerms,
      sections,
    };
  });
}

export async function getLoginLockoutConfig(): Promise<{
  maxFailedAttempts: number;
  lockoutMinutes: number;
}> {
  const rows = await db.setting.findMany({
    where: { key: { in: [MAX_FAILED_ATTEMPTS_KEY, LOCKOUT_MINUTES_KEY] } },
    select: { key: true, valueJson: true },
  });
  const map = new Map(rows.map((r) => [r.key, r.valueJson]));
  const rawMax = map.get(MAX_FAILED_ATTEMPTS_KEY);
  const rawMins = map.get(LOCKOUT_MINUTES_KEY);
  return {
    maxFailedAttempts: typeof rawMax === "number" && rawMax >= 3 ? rawMax : 5,
    lockoutMinutes: typeof rawMins === "number" && rawMins >= 1 ? rawMins : 15,
  };
}
