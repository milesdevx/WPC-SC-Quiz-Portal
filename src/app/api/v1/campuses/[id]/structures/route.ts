import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

const toggleStructureSchema = z.object({
  divisionId: z.string().uuid("Select a valid academic structure"),
  isEnabled: z.boolean(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN"]);
  if (auth.error) return auth.error;

  const { id: campusId } = await context.params;
  if (!uuidSchema.safeParse(campusId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid campus ID.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = toggleStructureSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const [campus, division] = await Promise.all([
    db.campus.findUnique({ where: { id: campusId }, select: { id: true, code: true, name: true } }),
    db.academicDivision.findUnique({
      where: { id: parsed.data.divisionId },
      select: { id: true, code: true, shortName: true },
    }),
  ]);
  if (!campus) return apiError(404, "NOT_FOUND", "Campus not found.");
  if (!division) return apiError(404, "NOT_FOUND", "Academic structure not found.");

  const offering = await db.campusAcademicDivision.upsert({
    where: { campusId_divisionId: { campusId: campus.id, divisionId: division.id } },
    update: { isEnabled: parsed.data.isEnabled },
    create: {
      campusId: campus.id,
      divisionId: division.id,
      isEnabled: parsed.data.isEnabled,
    },
    select: {
      id: true,
      campusId: true,
      divisionId: true,
      isEnabled: true,
      division: { select: { id: true, code: true, shortName: true, name: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "CAMPUS_STRUCTURE_UPDATED",
    entityType: "CampusAcademicDivision",
    entityId: offering.id,
    metaJson: {
      campusCode: campus.code,
      divisionCode: division.code,
      isEnabled: offering.isEnabled,
    },
    request,
  });

  return NextResponse.json({ item: offering });
}
