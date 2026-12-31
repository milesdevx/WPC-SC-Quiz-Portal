import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { getDeptHeadDepartmentIds } from "@/lib/auth/permissions";
import { csvSafeCell } from "@/lib/csv-import";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

const uuidSchema = z.string().uuid();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") ?? "csv").toLowerCase();

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { code: true, departmentId: true } },
    },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
      return apiError(403, "FORBIDDEN", "Not allowed.");
    }
  } else if (!getDeptHeadDepartmentIds(auth.session.user).includes(quiz.course.departmentId)) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  const results = await db.result.findMany({
    where: { quizId },
    orderBy: { student: { fullName: "asc" } },
    select: {
      totalScore: true,
      maxScore: true,
      percentage: true,
      passed: true,
      releasedAt: true,
      student: { select: { studentId: true, fullName: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "REPORT_EXPORTED",
    entityType: "Quiz",
    entityId: quizId,
    metaJson: { format, rowCount: results.length },
    request,
  });

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Results");
    sheet.addRow(["Wolkite Polytechnic College and Satellite Campus (WPTC-SC)"]);
    sheet.addRow([`${quiz.course.code} — ${quiz.title}`]);
    sheet.addRow([]);
    sheet.addRow(["Student ID", "Student Name", "Score", "Max Score", "Percentage", "Status"]);
    for (const r of results) {
      sheet.addRow([
        r.student.studentId ?? "",
        r.student.fullName,
        Number(r.totalScore),
        Number(r.maxScore),
        Number(r.percentage),
        r.passed ? "PASS" : "FAIL",
      ]);
    }
    const buffer = await wb.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="wpcsc-${quiz.course.code}-results.xlsx"`,
      },
    });
  }

  const header = "Student ID,Student Name,Score,Max Score,Percentage,Status\n";
  const body = results
    .map((r) =>
      [
        csvSafeCell(r.student.studentId ?? ""),
        csvSafeCell(r.student.fullName),
        csvSafeCell(Number(r.totalScore)),
        csvSafeCell(Number(r.maxScore)),
        csvSafeCell(Number(r.percentage)),
        csvSafeCell(r.passed ? "PASS" : "FAIL"),
      ].join(","),
    )
    .join("\n");

  return new NextResponse(`\uFEFF${header}${body}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="wpcsc-${quiz.course.code}-results.csv"`,
    },
  });
}
