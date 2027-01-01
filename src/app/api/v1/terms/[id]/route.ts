import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessAcademicScope } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const updateTermSchema = z.object({
  code: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  startDate: z.string().min(1).optional(),
  endDate: z.string().min(1).optional(),
  isCurrent: z.boolean().optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const term = await db.term.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      campusId: true,
      divisionId: true,
      startDate: true,
      endDate: true,
    },
  });
  if (!term) return apiError(404, "NOT_FOUND", "Term not found.");

  if (
    (term.campusId || term.divisionId) &&
    !canAccessAcademicScope(auth.session.user, {
      campusId: term.campusId,
      divisionId: term.divisionId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot update terms outside your assigned campus and academic structure.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = updateTermSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const nextStartDate =
    parsed.data.startDate !== undefined ? new Date(parsed.data.startDate) : term.startDate;
  const nextEndDate =
    parsed.data.endDate !== undefined ? new Date(parsed.data.endDate) : term.endDate;
  if (
    Number.isNaN(nextStartDate.getTime()) ||
    Number.isNaN(nextEndDate.getTime()) ||
    nextEndDate <= nextStartDate
  ) {
    return apiError(400, "VALIDATION_ERROR", "End date must be after start date.");
  }

  const updated = await db.$transaction(async (tx) => {
    if (parsed.data.isCurrent) {
      await tx.term.updateMany({
        where: {
          isCurrent: true,
          campusId: term.campusId,
          divisionId: term.divisionId,
        },
        data: { isCurrent: false },
      });
    }
    return tx.term.update({
      where: { id },
      data: {
        ...(parsed.data.code !== undefined ? { code: parsed.data.code.toUpperCase() } : {}),
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.startDate !== undefined ? { startDate: nextStartDate } : {}),
        ...(parsed.data.endDate !== undefined ? { endDate: nextEndDate } : {}),
        ...(parsed.data.isCurrent !== undefined ? { isCurrent: parsed.data.isCurrent } : {}),
      },
      select: { id: true, code: true, name: true, isCurrent: true },
    });
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "TERM_UPDATED",
    entityType: "Term",
    entityId: id,
    metaJson: { code: updated.code, name: updated.name, isCurrent: updated.isCurrent },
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
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const term = await db.term.findUnique({
    where: { id },
    select: { id: true, code: true, name: true, campusId: true, divisionId: true },
  });
  if (!term) return apiError(404, "NOT_FOUND", "Term not found.");

  if (
    (term.campusId || term.divisionId) &&
    !canAccessAcademicScope(auth.session.user, {
      campusId: term.campusId,
      divisionId: term.divisionId,
    })
  ) {
    return apiError(
      403,
      "FORBIDDEN",
      "You cannot archive terms outside your assigned campus and academic structure.",
    );
  }

  await db.term.update({
    where: { id },
    data: { archivedAt: new Date(), isCurrent: false },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "TERM_ARCHIVED",
    entityType: "Term",
    entityId: id,
    metaJson: { code: term.code, name: term.name },
    request,
  });

  return NextResponse.json({ ok: true });
}
