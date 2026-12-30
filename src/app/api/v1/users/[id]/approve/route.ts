import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDivision } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const decisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, status: true, role: true, divisionId: true },
  });
  if (!user) return apiError(404, "NOT_FOUND", "User not found.");
  if (user.divisionId && !canAccessDivision(auth.session.user, user.divisionId)) {
    return apiError(403, "FORBIDDEN", "You cannot approve users outside your assigned program.");
  }
  if (user.status !== "PENDING_APPROVAL") {
    return apiError(400, "BAD_REQUEST", "This user is not pending approval.");
  }

  const nextStatus = parsed.data.decision === "APPROVE" ? "ACTIVE" : "ARCHIVED";
  const updated = await db.user.update({
    where: { id },
    data: {
      status: nextStatus,
      ...(nextStatus === "ARCHIVED" ? { archivedAt: new Date() } : {}),
    },
    select: { id: true, fullName: true, status: true, role: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action:
      parsed.data.decision === "APPROVE"
        ? "USER_REGISTRATION_APPROVED"
        : "USER_REGISTRATION_REJECTED",
    entityType: "User",
    entityId: id,
    request,
  });

  return NextResponse.json({ item: updated });
}
