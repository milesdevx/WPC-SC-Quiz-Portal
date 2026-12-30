import { NextResponse } from "next/server";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import {
  getUserPreferences,
  isPathAllowedForRole,
  patchPreferencesSchema,
  updateUserPreferences,
} from "@/lib/user-preferences";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const preferences = await getUserPreferences(db, auth.session.user.id);
  const safeLastVisited =
    preferences.lastVisitedPath &&
    isPathAllowedForRole(auth.session.user.role, preferences.lastVisitedPath)
      ? preferences.lastVisitedPath
      : null;

  return NextResponse.json({
    preferences: {
      ...preferences,
      lastVisitedPath: safeLastVisited,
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

  const parsed = patchPreferencesSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const preferences = await updateUserPreferences(
    db,
    auth.session.user.id,
    auth.session.user.role,
    parsed.data,
  );

  return NextResponse.json({ preferences });
}
