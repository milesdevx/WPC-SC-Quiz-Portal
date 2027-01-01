import { NextResponse } from "next/server";
import { z } from "zod";
import { isStructureEnabledForCampus } from "@/lib/academic-structure-server";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { csvUserRowSchema, generateTemporaryPassword, parseCsvRecords } from "@/lib/csv-import";
import { db } from "@/lib/db";

const importRequestSchema = z.object({
  mode: z.enum(["preview", "commit"]),
  csvText: z.string().min(1, "Paste or upload CSV data"),
  updateExisting: z.boolean().optional().default(false),
});

export interface ImportRowValidation {
  rowNumber: number;
  action: "create" | "restore" | "update";
  fullName: string;
  username: string;
  role: string;
  studentId: string;
  employeeId: string;
  email: string;
  departmentCode: string;
  divisionCode: string;
  campusCode: string;
  studyProgramCode: string;
  levelName: string;
  status: string;
  valid: boolean;
  errors: string[];
}

function parseLevelRank(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const digitMatch = s.match(/([1-5])\b/);
  if (digitMatch?.[1]) return Number(digitMatch[1]);
  if (/\bv\b/.test(s) || s.endsWith(" v")) return 5;
  if (/\biv\b/.test(s) || s.endsWith(" iv")) return 4;
  if (/\biii\b/.test(s) || s.endsWith(" iii")) return 3;
  if (/\bii\b/.test(s) || s.endsWith(" ii")) return 2;
  if (/\bi\b/.test(s) || s.endsWith(" i")) return 1;
  return null;
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = importRequestSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const records = parseCsvRecords(parsed.data.csvText);
  if (records.length < 2) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "CSV must contain a header row and at least one data row.",
    );
  }
  if (records.length > 501) {
    return apiError(400, "VALIDATION_ERROR", "Maximum 500 rows per import batch.");
  }

  const headerRow = (records[0] ?? []).map((h) => h.toLowerCase().trim());
  const colIndex = (...names: string[]) => {
    for (const name of names) {
      const idx = headerRow.indexOf(name.toLowerCase().trim());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxName = colIndex("fullName", "User", "Name");
  const idxUsername = colIndex("username", "User Name");
  const idxRole = colIndex("role");
  const idxStudentId = colIndex("studentId", "student id", "id");
  const idxIdOrEmail = colIndex("id / email", "id/email");
  const idxEmployeeId = colIndex("employeeId", "employee id");
  const idxEmail = colIndex("email");
  const idxDept = colIndex("departmentCode", "department", "dept");
  const idxDivision = colIndex(
    "program",
    "structure",
    "academic structure",
    "division",
    "divisionCode",
  );
  const idxCampus = colIndex("campus", "campusCode");
  const idxStudyProgram = colIndex(
    "study program",
    "occupational program",
    "studyProgram",
    "studyProgramCode",
  );
  const idxLevel = colIndex("year / level", "year/level", "academic year", "tvet level", "level");
  const idxStatus = colIndex("status");

  if (idxName === -1 || idxRole === -1 || idxDept === -1) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Required CSV columns missing. Include: User (fullName), Username, ID / Email (or studentId/email), Role, Department.",
    );
  }

  const [departments, divisions, campuses, programs, levels, existingUsers] = await Promise.all([
    db.department.findMany({
      where: { archivedAt: null },
      select: { id: true, code: true, name: true, divisionId: true, campusId: true },
    }),
    db.academicDivision.findMany({
      where: { archivedAt: null },
      select: { id: true, code: true, shortName: true, name: true },
    }),
    db.campus.findMany({
      where: { archivedAt: null },
      select: { id: true, code: true, name: true },
    }),
    db.program.findMany({
      where: { archivedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        departmentId: true,
        campusId: true,
        divisionId: true,
      },
    }),
    db.level.findMany({
      where: { archivedAt: null },
      select: { id: true, programId: true, name: true, rank: true, kind: true },
    }),
    db.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        studentId: true,
        employeeId: true,
        archivedAt: true,
      },
    }),
  ]);

  const deptByKey = new Map<string, (typeof departments)[number]>();
  for (const d of departments) {
    deptByKey.set(d.code.toLowerCase(), d);
    deptByKey.set(d.name.toLowerCase(), d);
  }

  const divisionByKey = new Map<string, string>();
  for (const div of divisions) {
    divisionByKey.set(div.code.toLowerCase(), div.id);
    divisionByKey.set(div.shortName.toLowerCase(), div.id);
    divisionByKey.set(div.name.toLowerCase(), div.id);
    if (div.code === "DIPLOMA") {
      divisionByKey.set("tvet", div.id);
      divisionByKey.set("diploma", div.id);
    }
  }

  const campusByKey = new Map<string, string>();
  for (const cam of campuses) {
    campusByKey.set(cam.code.toLowerCase(), cam.id);
    campusByKey.set(cam.name.toLowerCase(), cam.id);
  }
  const mainCampus = campuses.find((c) => c.code === "MAIN");
  const satCampus = campuses.find((c) => c.code === "SATELLITE");
  if (mainCampus) campusByKey.set("main", mainCampus.id);
  if (satCampus) campusByKey.set("satellite", satCampus.id);

  const programByKey = new Map<string, (typeof programs)[number]>();
  for (const prog of programs) {
    programByKey.set(prog.code.toLowerCase(), prog);
    programByKey.set(prog.name.toLowerCase(), prog);
  }

  const levelsByProgram = new Map<string, typeof levels>();
  for (const lvl of levels) {
    const bucket = levelsByProgram.get(lvl.programId) ?? [];
    bucket.push(lvl);
    levelsByProgram.set(lvl.programId, bucket);
  }

  const activeUsers = existingUsers.filter((u) => u.archivedAt === null);
  const archivedUsers = existingUsers.filter((u) => u.archivedAt !== null);

  const activeByUsername = new Map<string, string>();
  const activeByEmail = new Map<string, string>();
  const activeByStudentId = new Map<string, string>();
  const activeByEmployeeId = new Map<string, string>();
  for (const u of activeUsers) {
    if (u.username) activeByUsername.set(u.username.toLowerCase(), u.id);
    if (u.email) activeByEmail.set(u.email.toLowerCase(), u.id);
    if (u.studentId) activeByStudentId.set(u.studentId.toLowerCase(), u.id);
    if (u.employeeId) activeByEmployeeId.set(u.employeeId.toLowerCase(), u.id);
  }

  const archivedByStudentId = new Map<string, string>();
  const archivedByUsername = new Map<string, string>();
  const archivedByEmail = new Map<string, string>();
  const archivedByEmployeeId = new Map<string, string>();
  for (const u of archivedUsers) {
    if (u.studentId) archivedByStudentId.set(u.studentId.toLowerCase(), u.id);
    if (u.username) archivedByUsername.set(u.username.toLowerCase(), u.id);
    if (u.email) archivedByEmail.set(u.email.toLowerCase(), u.id);
    if (u.employeeId) archivedByEmployeeId.set(u.employeeId.toLowerCase(), u.id);
  }

  const seenUsernames = new Set<string>();
  const seenEmails = new Set<string>();
  const seenStudentIds = new Set<string>();
  const seenEmployeeIds = new Set<string>();

  const campusStructureCache = new Map<string, boolean>();
  const checkCampusStructure = async (campusId: string, divisionId: string) => {
    const key = `${campusId}:${divisionId}`;
    const cached = campusStructureCache.get(key);
    if (cached !== undefined) return cached;
    const enabled = await isStructureEnabledForCampus(campusId, divisionId);
    campusStructureCache.set(key, enabled);
    return enabled;
  };

  const rows: ImportRowValidation[] = [];
  const validRowsData: Array<{
    rowNumber: number;
    action: "create" | "restore" | "update";
    targetUserId: string | null;
    fullName: string;
    username: string | null;
    role: "STUDENT" | "INSTRUCTOR" | "DEPT_HEAD";
    studentId: string | null;
    employeeId: string | null;
    email: string | null;
    departmentId: string;
    divisionId: string | null;
    campusId: string | null;
    programId: string | null;
    levelId: string | null;
    status: "ACTIVE" | "SUSPENDED" | "PENDING_APPROVAL";
  }> = [];

  for (let i = 1; i < records.length; i++) {
    const raw = records[i] ?? [];
    const roleVal = (raw[idxRole] ?? "").trim().toUpperCase();
    const rawUsername = idxUsername >= 0 ? (raw[idxUsername] ?? "").trim() : "";
    const rawIdOrEmail = idxIdOrEmail >= 0 ? (raw[idxIdOrEmail] ?? "").trim() : "";
    let rawStudentId = idxStudentId >= 0 ? (raw[idxStudentId] ?? "").trim() : "";
    let rawEmployeeId = idxEmployeeId >= 0 ? (raw[idxEmployeeId] ?? "").trim() : "";
    let rawEmail = idxEmail >= 0 ? (raw[idxEmail] ?? "").trim() : "";

    if (rawIdOrEmail) {
      if (rawIdOrEmail.includes("@")) {
        if (!rawEmail) rawEmail = rawIdOrEmail;
      } else if (roleVal === "STUDENT") {
        if (!rawStudentId) rawStudentId = rawIdOrEmail;
      } else {
        if (!rawEmployeeId) rawEmployeeId = rawIdOrEmail;
      }
    }

    // Keep Username and ID in the same format by defaulting each to the other when blank.
    let resolvedUsername = rawUsername;
    if (!resolvedUsername) {
      resolvedUsername = rawStudentId || rawEmployeeId || "";
    }
    if (
      !rawStudentId &&
      roleVal === "STUDENT" &&
      resolvedUsername &&
      !resolvedUsername.includes("@")
    ) {
      rawStudentId = resolvedUsername;
    }
    if (
      !rawEmployeeId &&
      roleVal !== "STUDENT" &&
      resolvedUsername &&
      !resolvedUsername.includes("@")
    ) {
      rawEmployeeId = resolvedUsername;
    }

    const rawDept = (raw[idxDept] ?? "").trim();
    const rawDivision = idxDivision >= 0 ? (raw[idxDivision] ?? "").trim() : "";
    const rawCampus = idxCampus >= 0 ? (raw[idxCampus] ?? "").trim() : "";
    const rawStudyProgram = idxStudyProgram >= 0 ? (raw[idxStudyProgram] ?? "").trim() : "";
    const rawLevel = idxLevel >= 0 ? (raw[idxLevel] ?? "").trim() : "";
    const rawStatus = idxStatus >= 0 ? (raw[idxStatus] ?? "").trim().toUpperCase() : "";

    const candidate = {
      fullName: (raw[idxName] ?? "").trim(),
      username: resolvedUsername,
      role: roleVal,
      studentId: rawStudentId,
      employeeId: rawEmployeeId,
      email: rawEmail,
      departmentCode: rawDept,
      divisionCode: rawDivision,
      campusCode: rawCampus,
      studyProgramCode: rawStudyProgram,
      levelName: rawLevel,
      status: rawStatus || "ACTIVE",
    };

    const errors: string[] = [];
    const validated = csvUserRowSchema.safeParse(candidate);
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        errors.push(`${issue.path.join(".")}: ${issue.message}`);
      }
    }

    const usernameLower = candidate.username.toLowerCase();
    const emailLower = candidate.email.toLowerCase();
    const sidLower = candidate.studentId.toLowerCase();
    const eidLower = candidate.employeeId.toLowerCase();

    if (!usernameLower && !emailLower && !sidLower && !eidLower) {
      errors.push("Provide Username or ID / Email.");
    }

    const dept = deptByKey.get(rawDept.toLowerCase());
    if (!dept) {
      errors.push(`Unknown Department: ${rawDept || "(empty)"}`);
    }

    const resolvedDivisionId = rawDivision
      ? (divisionByKey.get(rawDivision.toLowerCase()) ?? null)
      : (dept?.divisionId ?? null);
    if (rawDivision && !resolvedDivisionId) {
      errors.push(`Unknown Program / Structure: ${rawDivision}`);
    }

    const resolvedCampusId = rawCampus
      ? (campusByKey.get(rawCampus.toLowerCase()) ?? null)
      : (dept?.campusId ?? null);
    if (rawCampus && !resolvedCampusId) {
      errors.push(`Unknown Campus: ${rawCampus}`);
    }

    if (
      resolvedCampusId &&
      resolvedDivisionId &&
      !(await checkCampusStructure(resolvedCampusId, resolvedDivisionId))
    ) {
      errors.push(
        `Academic structure "${rawDivision || "selected"}" is not enabled for this campus.`,
      );
    }

    if (
      dept &&
      !canAccessAcademicScope(auth.session.user, {
        campusId: resolvedCampusId,
        divisionId: resolvedDivisionId,
        departmentId: dept.id,
      })
    ) {
      errors.push("Not authorized for this campus, academic structure, or department.");
    }

    const resolvedProgram = rawStudyProgram
      ? (programByKey.get(rawStudyProgram.toLowerCase()) ?? null)
      : null;
    if (rawStudyProgram && !resolvedProgram) {
      errors.push(`Unknown Study / Occupational Program: ${rawStudyProgram}`);
    }
    if (resolvedProgram && dept && resolvedProgram.departmentId !== dept.id) {
      errors.push(`Program "${rawStudyProgram}" does not belong to department "${dept.name}".`);
    }

    let resolvedLevelId: string | null = null;
    if (rawLevel) {
      if (!resolvedProgram) {
        errors.push(
          `Specify Study / Occupational Program when setting Year / Level ("${rawLevel}").`,
        );
      } else {
        const progLevels = levelsByProgram.get(resolvedProgram.id) ?? [];
        const wantedRank = parseLevelRank(rawLevel);
        const match =
          progLevels.find((l) => l.name.toLowerCase() === rawLevel.toLowerCase()) ??
          (wantedRank !== null ? progLevels.find((l) => l.rank === wantedRank) : undefined);
        if (!match) {
          errors.push(
            `Level "${rawLevel}" is not configured for program "${resolvedProgram.name}".`,
          );
        } else {
          resolvedLevelId = match.id;
        }
      }
    }

    // Check CSV-internal duplicates
    if (usernameLower) {
      if (seenUsernames.has(usernameLower)) errors.push("Duplicate username in CSV.");
      seenUsernames.add(usernameLower);
    }
    if (emailLower) {
      if (seenEmails.has(emailLower)) errors.push("Duplicate email in CSV.");
      seenEmails.add(emailLower);
    }
    if (sidLower) {
      if (seenStudentIds.has(sidLower)) errors.push("Duplicate student ID in CSV.");
      seenStudentIds.add(sidLower);
    }
    if (eidLower) {
      if (seenEmployeeIds.has(eidLower)) errors.push("Duplicate employee ID in CSV.");
      seenEmployeeIds.add(eidLower);
    }

    // Match existing active/archived user
    const activeMatchIds = new Set<string>();
    if (usernameLower && activeByUsername.has(usernameLower)) {
      activeMatchIds.add(activeByUsername.get(usernameLower) as string);
    }
    if (emailLower && activeByEmail.has(emailLower)) {
      activeMatchIds.add(activeByEmail.get(emailLower) as string);
    }
    if (sidLower && activeByStudentId.has(sidLower)) {
      activeMatchIds.add(activeByStudentId.get(sidLower) as string);
    }
    if (eidLower && activeByEmployeeId.has(eidLower)) {
      activeMatchIds.add(activeByEmployeeId.get(eidLower) as string);
    }

    let action: "create" | "restore" | "update" = "create";
    let targetUserId: string | null = null;

    if (activeMatchIds.size > 1) {
      errors.push("Identifiers match multiple existing users.");
    } else if (activeMatchIds.size === 1) {
      if (parsed.data.updateExisting) {
        action = "update";
        targetUserId = Array.from(activeMatchIds)[0] ?? null;
      } else {
        if (usernameLower && activeByUsername.has(usernameLower)) {
          errors.push("Username already exists in database.");
        }
        if (emailLower && activeByEmail.has(emailLower)) {
          errors.push("Email already exists in database.");
        }
        if (sidLower && activeByStudentId.has(sidLower)) {
          errors.push("Student ID already exists in database.");
        }
        if (eidLower && activeByEmployeeId.has(eidLower)) {
          errors.push("Employee ID already exists in database.");
        }
      }
    } else {
      const restoreId =
        (sidLower ? archivedByStudentId.get(sidLower) : undefined) ??
        (usernameLower ? archivedByUsername.get(usernameLower) : undefined) ??
        (emailLower ? archivedByEmail.get(emailLower) : undefined) ??
        (eidLower ? archivedByEmployeeId.get(eidLower) : undefined) ??
        null;
      if (restoreId) {
        action = "restore";
        targetUserId = restoreId;
      }
    }

    rows.push({
      rowNumber: i + 1,
      action,
      ...candidate,
      valid: errors.length === 0,
      errors,
    });

    if (errors.length === 0 && validated.success && dept) {
      validRowsData.push({
        rowNumber: i + 1,
        action,
        targetUserId,
        fullName: validated.data.fullName,
        username: candidate.username || null,
        role: validated.data.role,
        studentId: candidate.studentId || null,
        employeeId: candidate.employeeId || null,
        email: emailLower || null,
        departmentId: dept.id,
        divisionId: resolvedDivisionId,
        campusId: resolvedCampusId,
        programId: resolvedProgram?.id ?? null,
        levelId: resolvedLevelId,
        status: (validated.data.status || "ACTIVE") as "ACTIVE" | "SUSPENDED" | "PENDING_APPROVAL",
      });
    }
  }

  const validCount = rows.filter((r) => r.valid).length;
  const invalidCount = rows.length - validCount;

  if (parsed.data.mode === "preview") {
    return NextResponse.json({
      mode: "preview",
      totalRows: rows.length,
      validCount,
      invalidCount,
      createCount: rows.filter((r) => r.valid && r.action === "create").length,
      restoreCount: rows.filter((r) => r.valid && r.action === "restore").length,
      updateCount: rows.filter((r) => r.valid && r.action === "update").length,
      rows,
    });
  }

  if (invalidCount > 0) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      `Fix ${invalidCount} invalid row${invalidCount === 1 ? "" : "s"} before importing.`,
    );
  }

  const createdCredentials: Array<{
    fullName: string;
    username: string | null;
    role: string;
    studentId: string | null;
    email: string | null;
    temporaryPassword: string;
  }> = [];

  const toCreateOrRestore = validRowsData.filter((r) => r.action !== "update");
  const toUpdate = validRowsData.filter((r) => r.action === "update");

  const prepared: Array<{
    row: (typeof validRowsData)[number];
    temporaryPassword: string;
    passwordHash: string;
  }> = [];
  const BATCH_SIZE = 16;
  for (let i = 0; i < toCreateOrRestore.length; i += BATCH_SIZE) {
    const chunk = toCreateOrRestore.slice(i, i + BATCH_SIZE);
    const hashed = await Promise.all(
      chunk.map(async (row) => {
        const temporaryPassword = row.role === "STUDENT" ? "1234" : generateTemporaryPassword();
        const passwordHash = await hashPassword(temporaryPassword);
        return { row, temporaryPassword, passwordHash };
      }),
    );
    prepared.push(...hashed);
  }

  const toCreate = prepared.filter((item) => item.row.action === "create");
  const toRestore = prepared.filter((item) => item.row.action === "restore");

  await db.$transaction(
    async (tx) => {
      for (const item of toRestore) {
        if (!item.row.targetUserId) continue;
        await tx.user.update({
          where: { id: item.row.targetUserId },
          data: {
            fullName: item.row.fullName,
            username: item.row.username,
            role: item.row.role,
            studentId: item.row.studentId,
            employeeId: item.row.employeeId,
            email: item.row.email,
            departmentId: item.row.departmentId,
            divisionId: item.row.divisionId,
            campusId: item.row.campusId,
            programId: item.row.programId,
            levelId: item.row.levelId,
            passwordHash: item.passwordHash,
            status: item.row.status,
            archivedAt: null,
            mustChangePassword: true,
          },
        });
      }
      for (const row of toUpdate) {
        if (!row.targetUserId) continue;
        await tx.user.update({
          where: { id: row.targetUserId },
          data: {
            fullName: row.fullName,
            username: row.username,
            role: row.role,
            studentId: row.studentId,
            employeeId: row.employeeId,
            email: row.email,
            departmentId: row.departmentId,
            divisionId: row.divisionId,
            campusId: row.campusId,
            programId: row.programId,
            levelId: row.levelId,
            status: row.status,
          },
        });
      }
      if (toCreate.length > 0) {
        await tx.user.createMany({
          data: toCreate.map((item) => ({
            fullName: item.row.fullName,
            username: item.row.username,
            role: item.row.role,
            studentId: item.row.studentId,
            employeeId: item.row.employeeId,
            email: item.row.email,
            departmentId: item.row.departmentId,
            divisionId: item.row.divisionId,
            campusId: item.row.campusId,
            programId: item.row.programId,
            levelId: item.row.levelId,
            passwordHash: item.passwordHash,
            status: item.row.status,
            mustChangePassword: true,
          })),
        });
      }
    },
    { timeout: 30_000 },
  );

  for (const item of prepared) {
    createdCredentials.push({
      fullName: item.row.fullName,
      username: item.row.username,
      role: item.row.role,
      studentId: item.row.studentId,
      email: item.row.email,
      temporaryPassword: item.temporaryPassword,
    });
  }

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USERS_CSV_IMPORTED",
    entityType: "User",
    metaJson: {
      createdCount: toCreate.length,
      restoredCount: toRestore.length,
      updatedCount: toUpdate.length,
    },
    request,
  });

  return NextResponse.json(
    {
      mode: "commit",
      importedCount: createdCredentials.length,
      updatedCount: toUpdate.length,
      credentials: createdCredentials,
    },
    { status: 201 },
  );
}
