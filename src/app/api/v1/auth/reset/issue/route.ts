import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canManageAccountRole } from "@/lib/auth/permissions";
import { hashToken } from "@/lib/auth/session";
import { db } from "@/lib/db";

const issueCodeSchema = z.object({
  identifier: z.string().trim().min(1, "Enter the user's student ID or email"),
  expiresInMinutes: z.coerce.number().int().min(5).max(1440).default(30),
});

function generateResetCode(): string {
  // Ambiguity-free alphabet (no 0/O, 1/I/L)
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    const b = bytes[i] ?? 0;
    out += alphabet[b % alphabet.length];
  }
  return out;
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
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = issueCodeSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error);
  }

  const identifier = parsed.data.identifier.trim();
  const target = await db.user.findFirst({
    where: {
      archivedAt: null,
      OR: [
        { email: identifier.toLowerCase() },
        { studentId: { equals: identifier, mode: "insensitive" } },
      ],
    },
    select: { id: true, fullName: true, email: true, studentId: true, role: true },
  });

  if (!target) {
    return apiError(404, "NOT_FOUND", "No active user found with that student ID or email.");
  }

  // Only SUPERADMIN may issue a reset code for a SUPERADMIN or ADMIN.
  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can issue reset codes for admins.");
  }

  const code = generateResetCode();
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + parsed.data.expiresInMinutes * 60_000);

  // Invalidate any previous unused codes for this user
  await db.passwordResetToken.updateMany({
    where: { userId: target.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  const record = await db.passwordResetToken.create({
    data: {
      userId: target.id,
      issuedById: auth.session.user.id,
      codeHash,
      expiresAt,
    },
    select: { id: true, expiresAt: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "AUTH_RESET_CODE_ISSUED",
    entityType: "User",
    entityId: target.id,
    metaJson: { resetTokenId: record.id, expiresAt: record.expiresAt.toISOString() },
    request,
  });

  return NextResponse.json({
    code,
    expiresAt: record.expiresAt.toISOString(),
    user: {
      id: target.id,
      fullName: target.fullName,
      studentId: target.studentId,
      email: target.email,
    },
  });
}
