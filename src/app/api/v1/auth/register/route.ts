import { NextResponse } from "next/server";
import { z } from "zod";
import { Role, UserStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import { isSelfRegistrationEnabled } from "@/lib/auth/settings";
import { db } from "@/lib/db";

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name").max(180),
    studentId: z.string().trim().min(3, "Enter your student ID").max(64),
    email: z
      .string()
      .trim()
      .email("Enter a valid email address")
      .toLowerCase()
      .optional()
      .or(z.literal("")),
    departmentId: z.string().uuid("Select a department"),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const enabled = await isSelfRegistrationEnabled();
  if (!enabled) {
    return apiError(
      403,
      "FORBIDDEN",
      "Self-registration is currently disabled. Contact your administrator.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error, "Check your registration details.");
  }

  const cleanEmail = parsed.data.email ? parsed.data.email.toLowerCase() : null;
  const studentId = parsed.data.studentId.trim();

  const existing = await db.user.findFirst({
    where: {
      OR: [
        { studentId: { equals: studentId, mode: "insensitive" } },
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ],
    },
    select: { studentId: true, email: true },
  });

  if (existing) {
    return apiError(409, "CONFLICT", "An account with this student ID or email already exists.");
  }

  const department = await db.department.findFirst({
    where: { id: parsed.data.departmentId, archivedAt: null },
    select: { id: true },
  });
  if (!department) {
    return apiError(400, "VALIDATION_ERROR", "Selected department was not found.", {
      departmentId: ["Select a valid department."],
    });
  }

  const passwordHash = await hashPassword(parsed.data.password);

  const user = await db.user.create({
    data: {
      role: Role.STUDENT,
      status: UserStatus.PENDING_APPROVAL,
      fullName: parsed.data.fullName,
      studentId,
      email: cleanEmail,
      departmentId: department.id,
      passwordHash,
      mustChangePassword: false,
    },
    select: { id: true, studentId: true, fullName: true, status: true },
  });

  await writeAuditLog({
    actorId: user.id,
    action: "AUTH_STUDENT_REGISTERED",
    entityType: "User",
    entityId: user.id,
    metaJson: { studentId: user.studentId, status: user.status },
    request,
  });

  return NextResponse.json(
    {
      user,
      message: "Registration submitted. An administrator must approve your account before login.",
    },
    { status: 201 },
  );
}
