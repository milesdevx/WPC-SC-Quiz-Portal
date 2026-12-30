import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

const resetSchema = z.object({
  newPassword: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
    .max(128, "Password must be at most 128 characters."),
  mustChangePassword: z.boolean().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN"]);
  if (auth.error) return auth.error;

  const { id: targetUserId } = await context.params;
  if (!uuidSchema.safeParse(targetUserId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid user ID.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const target = await db.user.findUnique({
    where: { id: targetUserId, archivedAt: null },
    select: { id: true, fullName: true, role: true, status: true },
  });
  if (!target) {
    return apiError(404, "NOT_FOUND", "Target user account not found.");
  }

  // Protect the last active SUPERADMIN account from accidental lockout via reset when self-resetting is not confirmed
  if (target.role === "SUPERADMIN" && target.status !== "ACTIVE") {
    const activeSupers = await db.user.count({
      where: { role: "SUPERADMIN", status: "ACTIVE", archivedAt: null },
    });
    if (activeSupers <= 1) {
      return apiError(409, "CONFLICT", "Cannot modify the last active SUPERADMIN account.");
    }
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);

  const revokedSessions = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: {
        passwordHash,
        mustChangePassword: parsed.data.mustChangePassword,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    const revoked = await tx.session.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return revoked.count;
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USER_PASSWORD_RESET_BY_SUPERADMIN",
    entityType: "User",
    entityId: target.id,
    metaJson: {
      targetRole: target.role,
      mustChangePassword: parsed.data.mustChangePassword,
      revokedSessions,
    },
    request,
  });

  return NextResponse.json({
    ok: true,
    revokedSessions,
  });
}
