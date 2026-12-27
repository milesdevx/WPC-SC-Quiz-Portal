import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { getInstructorCourseIds } from "@/lib/question-validation";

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
    select: {
      id: true,
      uploadedById: true,
      storageKey: true,
      mimeType: true,
      originalName: true,
      questionVersions: {
        select: {
          question: {
            select: {
              courseId: true,
              course: { select: { departmentId: true } },
            },
          },
          attemptQuestions: {
            select: {
              attempt: {
                select: {
                  studentId: true,
                  startedAt: true,
                  result: { select: { releasedAt: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!media) return apiError(404, "NOT_FOUND", "Media not found.");

  const { role, id: userId, departmentId } = auth.session.user;
  let allowed = false;

  if (role === "STUDENT") {
    // Student may access media ONLY for their own attempt (after start or when result is released).
    allowed = media.questionVersions.some((qv) =>
      qv.attemptQuestions.some(
        (aq) =>
          aq.attempt.studentId === userId &&
          (aq.attempt.startedAt.getTime() <= Date.now() || aq.attempt.result?.releasedAt !== null),
      ),
    );
  } else if (role === "INSTRUCTOR") {
    if (media.uploadedById === userId) {
      allowed = true;
    } else {
      const ownedCourseIds = await getInstructorCourseIds(userId);
      allowed = media.questionVersions.some((qv) => ownedCourseIds.includes(qv.question.courseId));
    }
  } else if (role === "DEPT_HEAD") {
    allowed =
      departmentId !== null &&
      media.questionVersions.some((qv) => qv.question.course.departmentId === departmentId);
  }

  if (!allowed) {
    return apiError(403, "FORBIDDEN", "You do not have permission to access this media file.");
  }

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
