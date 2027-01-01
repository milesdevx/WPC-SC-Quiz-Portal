import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import {
  ALLOWED_REGISTRATION_PROGRAMS_KEY,
  activeProgramWhere,
  getActiveProgramsForSettings,
  parseAllowedProgramIds,
  SELF_REGISTRATION_KEY,
} from "@/lib/auth/settings";
import { db } from "@/lib/db";

const updateSettingsSchema = z
  .object({
    selfRegistrationEnabled: z.boolean().optional(),
    allowedProgramIds: z.array(z.string().uuid("Invalid program ID.")).optional(),
  })
  .refine(
    (data) => data.selfRegistrationEnabled !== undefined || data.allowedProgramIds !== undefined,
    { message: "Provide at least one setting to update." },
  );

export async function GET() {
  const auth = await requireApiRole(["SUPERADMIN"]);
  if (auth.error) return auth.error;

  const [rows, activePrograms] = await Promise.all([
    db.setting.findMany({
      where: { key: { in: [SELF_REGISTRATION_KEY, ALLOWED_REGISTRATION_PROGRAMS_KEY] } },
      select: { key: true, valueJson: true, updatedAt: true },
    }),
    getActiveProgramsForSettings(),
  ]);

  const selfRow = rows.find((r) => r.key === SELF_REGISTRATION_KEY);
  const programRow = rows.find((r) => r.key === ALLOWED_REGISTRATION_PROGRAMS_KEY);
  const activeIds = new Set(activePrograms.map((p) => p.id));
  const allowedProgramIds = parseAllowedProgramIds(programRow?.valueJson).filter((id) =>
    activeIds.has(id),
  );

  const latestUpdatedAt = [selfRow?.updatedAt, programRow?.updatedAt]
    .filter((d): d is Date => d instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  return NextResponse.json({
    selfRegistrationEnabled: selfRow?.valueJson === true,
    allowedProgramIds,
    activePrograms,
    updatedAt: latestUpdatedAt ?? null,
  });
}

export async function PATCH(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["SUPERADMIN"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error);
  }

  const existingRows = await db.setting.findMany({
    where: { key: { in: [SELF_REGISTRATION_KEY, ALLOWED_REGISTRATION_PROGRAMS_KEY] } },
    select: { key: true, valueJson: true, updatedAt: true },
  });
  const previousSelf =
    existingRows.find((r) => r.key === SELF_REGISTRATION_KEY)?.valueJson === true;
  const previousProgramIds = parseAllowedProgramIds(
    existingRows.find((r) => r.key === ALLOWED_REGISTRATION_PROGRAMS_KEY)?.valueJson,
  );

  let nextProgramIds: string[] | undefined;
  let validatedPrograms: Array<{ id: string; code: string; name: string }> = [];

  if (parsed.data.allowedProgramIds !== undefined) {
    nextProgramIds = Array.from(new Set(parsed.data.allowedProgramIds));
    if (nextProgramIds.length > 0) {
      validatedPrograms = await db.program.findMany({
        where: {
          id: { in: nextProgramIds },
          ...activeProgramWhere(),
        },
        select: { id: true, code: true, name: true },
      });
      if (validatedPrograms.length !== nextProgramIds.length) {
        return apiError(
          400,
          "VALIDATION_ERROR",
          "One or more selected programs are inactive or unavailable.",
          {
            allowedProgramIds: ["Select only active programs from Academic Management."],
          },
        );
      }
    }
  }

  const result = await db.$transaction(async (tx) => {
    let selfEnabled = previousSelf;
    let allowedIds = previousProgramIds;
    let updatedAt: Date | null = null;

    if (parsed.data.selfRegistrationEnabled !== undefined) {
      const updated = await tx.setting.upsert({
        where: { key: SELF_REGISTRATION_KEY },
        update: { valueJson: parsed.data.selfRegistrationEnabled },
        create: {
          key: SELF_REGISTRATION_KEY,
          valueJson: parsed.data.selfRegistrationEnabled,
          description: "Allow students to self-register when enabled by SUPERADMIN.",
        },
        select: { valueJson: true, updatedAt: true },
      });
      selfEnabled = updated.valueJson === true;
      updatedAt = updated.updatedAt;
    }

    if (nextProgramIds !== undefined) {
      const updated = await tx.setting.upsert({
        where: { key: ALLOWED_REGISTRATION_PROGRAMS_KEY },
        update: { valueJson: nextProgramIds },
        create: {
          key: ALLOWED_REGISTRATION_PROGRAMS_KEY,
          valueJson: nextProgramIds,
          description: "Academic program IDs authorized for public student self-registration.",
        },
        select: { valueJson: true, updatedAt: true },
      });
      allowedIds = parseAllowedProgramIds(updated.valueJson);
      updatedAt = !updatedAt || updated.updatedAt > updatedAt ? updated.updatedAt : updatedAt;
    }

    return { selfRegistrationEnabled: selfEnabled, allowedProgramIds: allowedIds, updatedAt };
  });

  if (parsed.data.selfRegistrationEnabled !== undefined) {
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "SETTING_UPDATED",
      entityType: "Setting",
      entityId: SELF_REGISTRATION_KEY,
      metaJson: {
        previous: previousSelf,
        next: result.selfRegistrationEnabled,
      },
      request,
    });
  }

  if (nextProgramIds !== undefined) {
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "SETTING_UPDATED",
      entityType: "Setting",
      entityId: ALLOWED_REGISTRATION_PROGRAMS_KEY,
      metaJson: {
        previousCount: previousProgramIds.length,
        nextCount: result.allowedProgramIds.length,
        previousProgramIds,
        nextProgramIds: result.allowedProgramIds,
        enabledPrograms: validatedPrograms.map((p) => p.name),
      },
      request,
    });
  }

  return NextResponse.json(result);
}
