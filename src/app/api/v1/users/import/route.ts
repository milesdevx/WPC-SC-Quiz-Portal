import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { csvUserRowSchema, generateTemporaryPassword, parseCsvRecords } from "@/lib/csv-import";
import { db } from "@/lib/db";

const importRequestSchema = z.object({
  mode: z.enum(["preview", "commit"]),
  csvText: z.string().min(1, "Paste or upload CSV data"),
});

export interface ImportRowValidation {
  rowNumber: number;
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
  status: string;
  valid: boolean;
  errors: string[];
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
  const idxDivision = colIndex("program", "division", "divisionCode");
  const idxCampus = colIndex("campus", "campusCode");
  const idxStudyProgram = colIndex("study program", "studyProgram", "studyProgramCode");
  const idxStatus = colIndex("status");

  if (idxName === -1 || idxRole === -1 || idxDept === -1) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Required CSV columns missing. Include: User (fullName), Username, ID / Email (or studentId/email), Role, Department.",
    );
  }

  const [departments, divisions, campuses, programs, existingUsers] = await Promise.all([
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
      select: { id: true, code: true, name: true, departmentId: true },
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
  }

  const campusByKey = new Map<string, string>();
  for (const cam of campuses) {
    campusByKey.set(cam.code.toLowerCase(), cam.id);
    campusByKey.set(cam.name.toLowerCase(), cam.id);
  }

  const programByKey = new Map<string, string>();
  for (const prog of programs) {
    programByKey.set(prog.code.toLowerCase(), prog.id);
    programByKey.set(prog.name.toLowerCase(), prog.id);
  }

  const activeUsers = existingUsers.filter((u) => u.archivedAt === null);
  const archivedUsers = existingUsers.filter((u) => u.archivedAt !== null);

  const usedUsernames = new Set(
    activeUsers.map((u) => u.username?.toLowerCase()).filter(Boolean) as string[],
  );
  const usedEmails = new Set(
    activeUsers.map((u) => u.email?.toLowerCase()).filter(Boolean) as string[],
  );
  const usedStudentIds = new Set(
    activeUsers.map((u) => u.studentId?.toLowerCase()).filter(Boolean) as string[],
  );
  const usedEmployeeIds = new Set(
    activeUsers.map((u) => u.employeeId?.toLowerCase()).filter(Boolean) as string[],
  );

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

  const rows: ImportRowValidation[] = [];
  const validRowsData: Array<{
    rowNumber: number;
    restoreId: string | null;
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
      errors.push(`Unknown departmentCode: ${rawDept || "(empty)"}`);
    }

    const resolvedDivisionId = rawDivision
      ? (divisionByKey.get(rawDivision.toLowerCase()) ?? null)
      : (dept?.divisionId ?? null);
    if (rawDivision && !resolvedDivisionId) {
      errors.push(`Unknown Program: ${rawDivision}`);
    }

    const resolvedCampusId = rawCampus
      ? (campusByKey.get(rawCampus.toLowerCase()) ?? null)
      : (dept?.campusId ?? null);
    if (rawCampus && !resolvedCampusId) {
      errors.push(`Unknown Campus: ${rawCampus}`);
    }

    const resolvedProgramId = rawStudyProgram
      ? (programByKey.get(rawStudyProgram.toLowerCase()) ?? null)
      : null;
    if (rawStudyProgram && !resolvedProgramId) {
      errors.push(`Unknown Study Program: ${rawStudyProgram}`);
    }

    if (usernameLower) {
      if (usedUsernames.has(usernameLower)) errors.push("Username already exists in database.");
      if (seenUsernames.has(usernameLower)) errors.push("Duplicate username in CSV.");
      seenUsernames.add(usernameLower);
    }
    if (emailLower) {
      if (usedEmails.has(emailLower)) errors.push("Email already exists in database.");
      if (seenEmails.has(emailLower)) errors.push("Duplicate email in CSV.");
      seenEmails.add(emailLower);
    }
    if (sidLower) {
      if (usedStudentIds.has(sidLower)) errors.push("Student ID already exists in database.");
      if (seenStudentIds.has(sidLower)) errors.push("Duplicate student ID in CSV.");
      seenStudentIds.add(sidLower);
    }
    if (eidLower) {
      if (usedEmployeeIds.has(eidLower)) errors.push("Employee ID already exists in database.");
      if (seenEmployeeIds.has(eidLower)) errors.push("Duplicate employee ID in CSV.");
      seenEmployeeIds.add(eidLower);
    }

    rows.push({
      rowNumber: i + 1,
      ...candidate,
      valid: errors.length === 0,
      errors,
    });

    if (errors.length === 0 && validated.success && dept) {
      const restoreId =
        (sidLower ? archivedByStudentId.get(sidLower) : undefined) ??
        (usernameLower ? archivedByUsername.get(usernameLower) : undefined) ??
        (emailLower ? archivedByEmail.get(emailLower) : undefined) ??
        (eidLower ? archivedByEmployeeId.get(eidLower) : undefined) ??
        null;
      validRowsData.push({
        rowNumber: i + 1,
        restoreId,
        fullName: validated.data.fullName,
        username: candidate.username || null,
        role: validated.data.role,
        studentId: candidate.studentId || null,
        employeeId: candidate.employeeId || null,
        email: emailLower || null,
        departmentId: dept.id,
        divisionId: resolvedDivisionId,
        campusId: resolvedCampusId,
        programId: resolvedProgramId,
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

  const prepared: Array<{
    row: (typeof validRowsData)[number];
    temporaryPassword: string;
    passwordHash: string;
  }> = [];
  const BATCH_SIZE = 16;
  for (let i = 0; i < validRowsData.length; i += BATCH_SIZE) {
    const chunk = validRowsData.slice(i, i + BATCH_SIZE);
    const hashed = await Promise.all(
      chunk.map(async (row) => {
        const temporaryPassword = row.role === "STUDENT" ? "1234" : generateTemporaryPassword();
        const passwordHash = await hashPassword(temporaryPassword);
        return { row, temporaryPassword, passwordHash };
      }),
    );
    prepared.push(...hashed);
  }

  const toCreate = prepared.filter((item) => !item.row.restoreId);
  const toRestore = prepared.filter((item) => item.row.restoreId !== null);

  await db.$transaction(
    async (tx) => {
      for (const item of toRestore) {
        if (!item.row.restoreId) continue;
        await tx.user.update({
          where: { id: item.row.restoreId },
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
            passwordHash: item.passwordHash,
            status: item.row.status,
            archivedAt: null,
            mustChangePassword: true,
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
    metaJson: { importedCount: createdCredentials.length },
    request,
  });

  return NextResponse.json(
    {
      mode: "commit",
      importedCount: createdCredentials.length,
      credentials: createdCredentials,
    },
    { status: 201 },
  );
}
