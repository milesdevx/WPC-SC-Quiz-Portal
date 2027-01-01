import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiAuth } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import { resolveCompanionName } from "@/lib/i18n/exam-messages";

const updateProfileSchema = z.object({
  gender: z.enum(["MALE", "FEMALE"]).nullable(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const user = await db.user.findUnique({
    where: { id: auth.session.user.id },
    select: {
      id: true,
      role: true,
      fullName: true,
      gender: true,
    },
  });

  if (!user) return apiError(404, "NOT_FOUND", "User not found.");

  return NextResponse.json({
    profile: {
      ...user,
      companionName: resolveCompanionName(user.gender),
    },
  });
}

export async function PATCH(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const existing = await db.user.findUnique({
    where: { id: auth.session.user.id },
    select: { id: true, gender: true },
  });
  if (!existing) return apiError(404, "NOT_FOUND", "User not found.");

  const updated = await db.user.update({
    where: { id: auth.session.user.id },
    data: { gender: parsed.data.gender },
    select: {
      id: true,
      role: true,
      fullName: true,
      gender: true,
    },
  });

  if (existing.gender !== updated.gender) {
    await writeAuditLog({
      actorId: auth.session.user.id,
      action: "PROFILE_UPDATED",
      entityType: "User",
      entityId: updated.id,
      metaJson: {
        changes: {
          gender: {
            previous: existing.gender,
            next: updated.gender,
          },
        },
      },
      request,
    });
  }

  return NextResponse.json({
    profile: {
      ...updated,
      companionName: resolveCompanionName(updated.gender),
    },
  });
}
