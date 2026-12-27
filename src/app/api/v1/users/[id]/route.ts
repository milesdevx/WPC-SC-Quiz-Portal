import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canManageAccountRole } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(180).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  departmentId: z.string().uuid().nullable().optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!target) return apiError(404, "NOT_FOUND", "User not found.");

  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can edit admin accounts.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const updated = await db.user.update({
    where: { id },
    data: {
      ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.departmentId !== undefined ? { departmentId: parsed.data.departmentId } : {}),
    },
    select: { id: true, fullName: true, status: true, role: true, departmentId: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USER_UPDATED",
    entityType: "User",
    entityId: id,
    metaJson: { status: updated.status },
    request,
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid user ID.");

  if (id === auth.session.user.id) {
    return apiError(400, "BAD_REQUEST", "You cannot archive your own account.");
  }

  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!target) return apiError(404, "NOT_FOUND", "User not found.");

  if (!canManageAccountRole(auth.session.user.role, target.role)) {
    return apiError(403, "FORBIDDEN", "Only a SUPERADMIN can archive admin accounts.");
  }

  await db.user.update({
    where: { id },
    data: { archivedAt: new Date(), status: "ARCHIVED" },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "USER_ARCHIVED",
    entityType: "User",
    entityId: id,
    request,
  });

  return NextResponse.json({ ok: true });
}
