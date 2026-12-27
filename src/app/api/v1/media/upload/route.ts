import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  detectImageMimeFromBytes,
  extensionForMime,
  getMaxUploadBytes,
} from "@/lib/media-validation";

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, "BAD_REQUEST", "Expected multipart form data.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError(400, "VALIDATION_ERROR", "Attach an image file.");
  }

  const maxBytes = getMaxUploadBytes();
  if (file.size <= 0 || file.size > maxBytes) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      `Image must be smaller than ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    );
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return apiError(400, "VALIDATION_ERROR", "Only PNG, JPEG, and WebP images are allowed.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const detectedMime = detectImageMimeFromBytes(bytes);

  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "File content is not a valid PNG, JPEG, or WebP image.",
    );
  }

  const uploadDir = resolve(process.env.UPLOAD_DIR ?? "./storage/uploads");
  await mkdir(uploadDir, { recursive: true });

  const storageKey = `${randomUUID()}${extensionForMime(detectedMime)}`;
  const fullPath = join(uploadDir, storageKey);
  await writeFile(fullPath, bytes);

  const media = await db.media.create({
    data: {
      uploadedById: auth.session.user.id,
      originalName: file.name.slice(0, 255),
      storageKey,
      mimeType: detectedMime,
      sizeBytes: file.size,
    },
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "MEDIA_UPLOADED",
    entityType: "Media",
    entityId: media.id,
    metaJson: { mimeType: media.mimeType, sizeBytes: media.sizeBytes },
    request,
  });

  return NextResponse.json({ item: media, url: `/api/v1/media/${media.id}` }, { status: 201 });
}
