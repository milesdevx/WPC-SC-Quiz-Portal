import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { canAccessDepartment } from "@/lib/auth/permissions";
import { parseCsvRecords } from "@/lib/csv-import";
import { db } from "@/lib/db";

const uuidSchema = z.string().uuid();
const enrollSchema = z.union([
  z.object({
    studentIdentifier: z.string().trim().min(1, "Enter student ID or email"),
  }),
  z.object({
    csvText: z.string().min(1, "Provide CSV student identifiers"),
  }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: sectionId } = await context.params;
  if (!uuidSchema.safeParse(sectionId).success) {
    return apiError(400, "BAD_REQUEST", "Invalid section ID.");
  }

  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: { id: true, course: { select: { departmentId: true, code: true } } },
  });
  if (!section) return apiError(404, "NOT_FOUND", "Section not found.");

  if (
    !canAccessDepartment(
      auth.session.user.role,
      auth.session.user.departmentId,
      section.course.departmentId,
    )
  ) {
    return apiError(403, "FORBIDDEN", "You can only enroll students in your own department.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const identifiers: string[] = [];
  if ("studentIdentifier" in parsed.data) {
    identifiers.push(parsed.data.studentIdentifier.trim());
  } else {
    const records = parseCsvRecords(parsed.data.csvText);
    for (let i = 0; i < records.length; i++) {
      const cell = records[i]?.[0]?.trim() ?? "";
      if (!cell) continue;
      if (i === 0 && /^(studentid|email|identifier)$/i.test(cell)) continue;
      identifiers.push(cell);
    }
  }

  if (identifiers.length === 0) {
    return apiError(400, "VALIDATION_ERROR", "No student identifiers found.");
  }

  const students = await db.user.findMany({
    where: {
      role: "STUDENT",
      archivedAt: null,
      OR: identifiers.flatMap((id) => [
        { studentId: { equals: id, mode: "insensitive" as const } },
        { email: id.toLowerCase() },
      ]),
    },
    select: { id: true, studentId: true, email: true, fullName: true },
  });

  if (students.length === 0) {
    return apiError(404, "NOT_FOUND", "No matching student accounts were found.");
  }

  const result = await db.enrollment.createMany({
    data: students.map((s) => ({ studentId: s.id, sectionId })),
    skipDuplicates: true,
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "SECTION_STUDENTS_ENROLLED",
    entityType: "Section",
    entityId: sectionId,
    metaJson: { matched: students.length, enrolled: result.count },
    request,
  });

  return NextResponse.json(
    {
      matchedCount: students.length,
      enrolledCount: result.count,
      skippedDuplicates: students.length - result.count,
    },
    { status: 201 },
  );
}
