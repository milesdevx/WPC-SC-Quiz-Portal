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
    select: { id: true, role: true, divisionId: true, fullName: true },
  });
  if (!target) return apiError(404, "NOT_FOUND", "User not found.");

  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can revoke admin sessions.");
  }
  if (target.divisionId && !canAccessDivision(auth.session.user, target.divisionId)) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot revoke sessions for users outside your assigned program.",
    );
  }

  let reason: string | null = null;
  try {
    const body = (await request.json()) as { reason?: string };
    reason = body.reason?.trim() || null;
  } catch {
    // optional body
  }

  const result = await db.session.updateMany({
    where: { userId: id, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USER_SESSIONS_REVOKED",
    entityType: "User",
    entityId: id,
    metaJson: {
      revokedCount: result.count,
      divisionId: target.divisionId,
      ...(reason ? { reason } : {}),
    },
    request,
  });

  return NextResponse.json({ ok: true, revokedCount: result.count });
}
