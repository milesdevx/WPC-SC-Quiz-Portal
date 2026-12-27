import { NextResponse } from "next/server";
import { z } from "zod";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { canManageAccountRole } from "@/lib/auth/permissions";
import { generateTemporaryPassword } from "@/lib/csv-import";
import { db } from "@/lib/db";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(180),
  role: z.enum(["ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"]),
  studentId: z.string().trim().max(64).optional().or(z.literal("")),
  employeeId: z.string().trim().max(64).optional().or(z.literal("")),
  email: z.string().trim().email().toLowerCase().optional().or(z.literal("")),
  departmentId: z.string().uuid().optional().or(z.literal("")),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const roleParam = searchParams.get("role") ?? "";
  const statusParam = searchParams.get("status") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "20")));

  const validRoles = ["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"];
  const validStatuses = ["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"];

  const where = {
    archivedAt: null,
    ...(validRoles.includes(roleParam) ? { role: roleParam as Role } : {}),
    ...(validStatuses.includes(statusParam) ? { status: statusParam as UserStatus } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { studentId: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        role: true,
        studentId: true,
        employeeId: true,
        email: true,
        fullName: true,
        status: true,
        mustChangePassword: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        department: { select: { id: true, code: true, name: true } },
        createdAt: true,
      },
    }),
    db.user.count({ where }),
  ]);

  return NextResponse.json({ items, total, page, pageSize });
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
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  if (!canManageAccountRole(auth.session.user.role, parsed.data.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can create ADMIN accounts.");
  }

  const email = parsed.data.email || null;
  const studentId = parsed.data.studentId || null;
  const employeeId = parsed.data.employeeId || null;

  if (!email && !studentId) {
    return apiError(400, "VALIDATION_ERROR", "Provide at least a student ID or email address.");
  }

  const tempPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(tempPassword);

  try {
    const user = await db.user.create({
      data: {
        fullName: parsed.data.fullName,
        role: parsed.data.role,
        email,
        studentId,
        employeeId,
        departmentId: parsed.data.departmentId || null,
        passwordHash,
        status: "ACTIVE",
        mustChangePassword: true,
      },
      select: {
        id: true,
        fullName: true,
        role: true,
        email: true,
        studentId: true,
        status: true,
        mustChangePassword: true,
      },
    });

    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user.id,
      metaJson: { role: user.role, studentId: user.studentId, email: user.email },
      request,
    });

    return NextResponse.json({ item: user, temporaryPassword: tempPassword }, { status: 201 });
  } catch {
    return apiError(
      409,
      "CONFLICT",
      "A user with this student ID, employee ID, or email already exists.",
    );
  }
}
