import { randomBytes } from "node:crypto";
import { z } from "zod";

export const importableRoleSchema = z.enum(["STUDENT", "INSTRUCTOR", "DEPT_HEAD"]);

export const csvUserRowSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(180),
  username: z.string().trim().max(64).optional().or(z.literal("")),
  role: importableRoleSchema,
  studentId: z.string().trim().max(64).optional().or(z.literal("")),
  employeeId: z.string().trim().max(64).optional().or(z.literal("")),
  email: z.string().trim().email("Invalid email format").toLowerCase().optional().or(z.literal("")),
  departmentCode: z.string().trim().min(1, "Department code is required").max(64),
  divisionCode: z.string().trim().max(64).optional().or(z.literal("")),
  campusCode: z.string().trim().max(64).optional().or(z.literal("")),
  studyProgramCode: z.string().trim().max(64).optional().or(z.literal("")),
  levelName: z.string().trim().max(80).optional().or(z.literal("")),
  status: z.enum(["ACTIVE", "SUSPENDED", "PENDING_APPROVAL"]).optional().or(z.literal("")),
});

export type CsvUserRow = z.infer<typeof csvUserRowSchema>;

/**
 * Protects exported CSV cells against spreadsheet formula injection (CSV/Excel).
 * Any value starting with =, +, -, @, tab, or CR is prefixed with a single quote.
 */
export function csvSafeCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  const needsPrefix = /^[=+\-@\t\r]/.test(str);
  const neutralized = needsPrefix ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Generates a unique, readable temporary password guaranteed to pass passwordSchema
 * (min 12 chars, includes uppercase, lowercase, and digit).
 */
export function generateTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const bytes = randomBytes(12);

  const pick = (pool: string, b: number) => pool[b % pool.length] ?? "A";
  const chars = [
    pick(upper, bytes[0] ?? 0),
    pick(lower, bytes[1] ?? 1),
    pick(digits, bytes[2] ?? 2),
  ];
  for (let i = 3; i < 12; i++) {
    chars.push(pick(all, bytes[i] ?? i));
  }
  return chars.join("");
}

/**
 * RFC-4180 aware CSV parser supporting quoted fields and CRLF/LF line endings.
 */
export function parseCsvRecords(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, "");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    const next = text[i + 1] ?? "";

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}
