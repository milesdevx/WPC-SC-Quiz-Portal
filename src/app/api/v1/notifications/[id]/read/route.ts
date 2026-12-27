import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const result = await db.notification.updateMany({
    where: { id, userId: auth.session.user.id, readAt: null },
    data: { readAt: new Date() },
  });

  if (result.count === 0) {
    return apiError(404, "NOT_FOUND", "Unread notification not found.");
  }

  return NextResponse.json({ ok: true });
}
