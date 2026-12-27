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
  role: string;
  studentId: string;
  employeeId: string;
  email: string;
  departmentCode: string;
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
  const colIndex = (name: string) => headerRow.indexOf(name.toLowerCase());

  const idxName = colIndex("fullName");
  const idxRole = colIndex("role");
  const idxStudentId = colIndex("studentId");
  const idxEmployeeId = colIndex("employeeId");
  const idxEmail = colIndex("email");
  const idxDept = colIndex("departmentCode");

  if (idxName === -1 || idxRole === -1 || idxDept === -1) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Required CSV columns missing. Include: fullName, role, departmentCode, studentId, email, employeeId.",
    );
  }

  const departments = await db.department.findMany({
    where: { archivedAt: null },
    select: { id: true, code: true },
  });
  const deptByCode = new Map(departments.map((d) => [d.code.toUpperCase(), d.id]));

  const existingUsers = await db.user.findMany({
    select: { email: true, studentId: true, employeeId: true },
  });
  const usedEmails = new Set(
    existingUsers.map((u) => u.email?.toLowerCase()).filter(Boolean) as string[],
  );
  const usedStudentIds = new Set(
    existingUsers.map((u) => u.studentId?.toLowerCase()).filter(Boolean) as string[],
  );
  const usedEmployeeIds = new Set(
    existingUsers.map((u) => u.employeeId?.toLowerCase()).filter(Boolean) as string[],
  );

  const seenEmails = new Set<string>();
  const seenStudentIds = new Set<string>();
  const seenEmployeeIds = new Set<string>();

  const rows: ImportRowValidation[] = [];
  const validRowsData: Array<{
    rowNumber: number;
    fullName: string;
    role: "STUDENT" | "INSTRUCTOR" | "DEPT_HEAD";
    studentId: string | null;
    employeeId: string | null;
    email: string | null;
    departmentId: string;
  }> = [];

  for (let i = 1; i < records.length; i++) {
    const raw = records[i] ?? [];
    const candidate = {
      fullName: raw[idxName] ?? "",
      role: (raw[idxRole] ?? "").toUpperCase(),
      studentId: idxStudentId >= 0 ? (raw[idxStudentId] ?? "") : "",
      employeeId: idxEmployeeId >= 0 ? (raw[idxEmployeeId] ?? "") : "",
      email: idxEmail >= 0 ? (raw[idxEmail] ?? "") : "",
      departmentCode: (raw[idxDept] ?? "").toUpperCase(),
    };

    const errors: string[] = [];
    const validated = csvUserRowSchema.safeParse(candidate);
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        errors.push(`${issue.path.join(".")}: ${issue.message}`);
      }
    }

    const emailLower = candidate.email.toLowerCase();
    const sidLower = candidate.studentId.toLowerCase();
    const eidLower = candidate.employeeId.toLowerCase();

    if (!emailLower && !sidLower) {
      errors.push("Provide at least studentId or email.");
    }

    const deptId = deptByCode.get(candidate.departmentCode);
    if (!deptId) {
      errors.push(`Unknown departmentCode: ${candidate.departmentCode || "(empty)"}`);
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

    if (errors.length === 0 && validated.success && deptId) {
      validRowsData.push({
        rowNumber: i + 1,
        fullName: validated.data.fullName,
        role: validated.data.role,
        studentId: candidate.studentId || null,
        employeeId: candidate.employeeId || null,
        email: emailLower || null,
        departmentId: deptId,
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
    role: string;
    studentId: string | null;
    email: string | null;
    temporaryPassword: string;
  }> = [];

  // Hash passwords with bounded concurrency so 500-user imports finish fast without starving CPU.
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
        const temporaryPassword = generateTemporaryPassword();
        const passwordHash = await hashPassword(temporaryPassword);
        return { row, temporaryPassword, passwordHash };
      }),
    );
    prepared.push(...hashed);
  }

  // Single batched createMany inside a transaction prevents Prisma's 5s interactive-tx timeout on 500 users.
  await db.$transaction(
    async (tx) => {
      await tx.user.createMany({
        data: prepared.map((item) => ({
          fullName: item.row.fullName,
          role: item.row.role,
          studentId: item.row.studentId,
          employeeId: item.row.employeeId,
          email: item.row.email,
          departmentId: item.row.departmentId,
          passwordHash: item.passwordHash,
          status: "ACTIVE" as const,
          mustChangePassword: true,
        })),
      });
    },
    { timeout: 30_000 },
  );

  for (const item of prepared) {
    createdCredentials.push({
      fullName: item.row.fullName,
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
