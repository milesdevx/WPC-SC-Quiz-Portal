import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError(400, "BAD_REQUEST", "Invalid media ID.");
  }

  const media = await db.media.findUnique({
    where: { id },
    select: { storageKey: true, mimeType: true, originalName: true },
  });
  if (!media) return apiError(404, "NOT_FOUND", "Media not found.");

  const uploadDir = resolve(process.env.UPLOAD_DIR ?? "./storage/uploads");
  const safeKey = basename(media.storageKey);
  try {
    const data = await readFile(join(uploadDir, safeKey));
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": media.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return apiError(404, "NOT_FOUND", "Media file is missing.");
  }
}
