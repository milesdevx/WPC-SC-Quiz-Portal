import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDivision, canManageAccountRole } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError(400, "BAD_REQUEST", "Invalid user ID.");
  }

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      role: true,
      divisionId: true,
      fullName: true,
      failedLoginCount: true,
      lockedUntil: true,
    },
  });

  if (!target) {
    return apiError(404, "NOT_FOUND", "User not found.");
  }

  // Only SUPERADMIN may unlock ADMIN or SUPERADMIN accounts.
  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can unlock admin accounts.");
  }

  if (target.divisionId && !canAccessDivision(auth.session.user, target.divisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot unlock users outside your assigned program.");
  }

  const updated = await db.user.update({
    where: { id: target.id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
    },
    select: {
      id: true,
      fullName: true,
      failedLoginCount: true,
      lockedUntil: true,
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "AUTH_ACCOUNT_UNLOCKED",
    entityType: "User",
    entityId: target.id,
    metaJson: {
      previousFailedLoginCount: target.failedLoginCount,
      previousLockedUntil: target.lockedUntil?.toISOString() ?? null,
    },
    request,
  });

  return NextResponse.json({ user: updated, ok: true });
}
