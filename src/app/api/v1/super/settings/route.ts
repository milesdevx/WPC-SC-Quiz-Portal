import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { SELF_REGISTRATION_KEY } from "@/lib/auth/settings";
import { db } from "@/lib/db";

const updateSettingsSchema = z.object({
  selfRegistrationEnabled: z.boolean(),
});

export async function GET() {
  const auth = await requireApiRole(["SUPERADMIN"]);
  if (auth.error) return auth.error;

  const row = await db.setting.findUnique({
    where: { key: SELF_REGISTRATION_KEY },
    select: { valueJson: true, updatedAt: true },
  });

  return NextResponse.json({
    selfRegistrationEnabled: row?.valueJson === true,
    updatedAt: row?.updatedAt ?? null,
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

  const previous = await db.setting.findUnique({
    where: { key: SELF_REGISTRATION_KEY },
    select: { valueJson: true },
  });

  const updated = await db.setting.upsert({
    where: { key: SELF_REGISTRATION_KEY },
    update: { valueJson: parsed.data.selfRegistrationEnabled },
    create: {
      key: SELF_REGISTRATION_KEY,
      valueJson: parsed.data.selfRegistrationEnabled,
      description: "Allow students to self-register when enabled by SUPERADMIN.",
    },
    select: { valueJson: true, updatedAt: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SETTING_UPDATED",
    entityType: "Setting",
    entityId: SELF_REGISTRATION_KEY,
    metaJson: {
      previous: previous?.valueJson === true,
      next: parsed.data.selfRegistrationEnabled,
    },
    request,
  });

  return NextResponse.json({
    selfRegistrationEnabled: updated.valueJson === true,
    updatedAt: updated.updatedAt,
  });
}
