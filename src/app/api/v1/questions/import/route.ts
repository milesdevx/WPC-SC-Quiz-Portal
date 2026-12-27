import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { parseCsvRecords } from "@/lib/csv-import";
import { db } from "@/lib/db";
import { instructorOwnsCourse, QUESTION_TYPES } from "@/lib/question-validation";
import { sanitizeRichText } from "@/lib/sanitize-html";

const rowSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  stem: z.string().trim().min(2).max(10000),
  marks: z.coerce.number().positive().max(1000).default(1),
  topicName: z.string().trim().max(140).optional().or(z.literal("")),
  optionA: z.string().trim().optional().or(z.literal("")),
  optionB: z.string().trim().optional().or(z.literal("")),
  optionC: z.string().trim().optional().or(z.literal("")),
  optionD: z.string().trim().optional().or(z.literal("")),
  correct: z.string().trim().optional().or(z.literal("")),
  explanation: z.string().trim().optional().or(z.literal("")),
});

async function recordsFromUpload(file: File): Promise<string[][]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".xlsx")) {
    const workbook = new ExcelJS.Workbook();
    const buffer = await file.arrayBuffer();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const out: string[][] = [];
    sheet.eachRow((row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      out.push(values.map((v) => (v === null || v === undefined ? "" : String(v).trim())));
    });
    return out;
  }
  const text = await file.text();
  return parseCsvRecords(text);
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const auth = await requireApiRole(["INSTRUCTOR"]);
  if (auth.error) return auth.error;

  let courseId = "";
  let mode: "preview" | "commit" = "preview";
  let records: string[][] = [];

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const fd = await request.formData();
    courseId = String(fd.get("courseId") ?? "");
    mode = fd.get("mode") === "commit" ? "commit" : "preview";
    const file = fd.get("file");
    if (!(file instanceof File)) {
      return apiError(400, "VALIDATION_ERROR", "Upload a .csv or .xlsx file.");
    }
    records = await recordsFromUpload(file);
  } else {
    const body = (await request.json()) as {
      courseId?: string;
      mode?: string;
      csvText?: string;
    };
    courseId = body.courseId ?? "";
    mode = body.mode === "commit" ? "commit" : "preview";
    records = parseCsvRecords(body.csvText ?? "");
  }

  if (!z.string().uuid().safeParse(courseId).success) {
    return apiError(400, "VALIDATION_ERROR", "Select a valid course.");
  }

  const owns = await instructorOwnsCourse(auth.session.user.id, courseId);
  if (!owns) {
    return apiError(403, "FORBIDDEN", "You can only import questions into courses you teach.");
  }

  if (records.length < 2) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "File must include a header row and at least one question row.",
    );
  }

  const headers = (records[0] ?? []).map((h) => h.toLowerCase().trim());
  const idx = (name: string) => headers.indexOf(name.toLowerCase());
  const iType = idx("type");
  const iStem = idx("stem");
  if (iType === -1 || iStem === -1) {
    return apiError(400, "VALIDATION_ERROR", "Required columns missing: type, stem.");
  }

  const previewRows: Array<{
    rowNumber: number;
    type: string;
    stem: string;
    marks: string;
    valid: boolean;
    errors: string[];
  }> = [];

  const validItems: Array<z.infer<typeof rowSchema>> = [];

  for (let i = 1; i < records.length; i++) {
    const raw = records[i] ?? [];
    const candidate = {
      type: (raw[iType] ?? "").toUpperCase(),
      difficulty: (
        (idx("difficulty") >= 0 ? raw[idx("difficulty")] : "") || "MEDIUM"
      ).toUpperCase(),
      stem: raw[iStem] ?? "",
      marks: (idx("marks") >= 0 ? raw[idx("marks")] : "") || "1",
      topicName: idx("topic") >= 0 ? (raw[idx("topic")] ?? "") : "",
      optionA: idx("optionA") >= 0 ? (raw[idx("optionA")] ?? "") : "",
      optionB: idx("optionB") >= 0 ? (raw[idx("optionB")] ?? "") : "",
      optionC: idx("optionC") >= 0 ? (raw[idx("optionC")] ?? "") : "",
      optionD: idx("optionD") >= 0 ? (raw[idx("optionD")] ?? "") : "",
      correct: idx("correct") >= 0 ? (raw[idx("correct")] ?? "") : "",
      explanation: idx("explanation") >= 0 ? (raw[idx("explanation")] ?? "") : "",
    };

    const parsed = rowSchema.safeParse(candidate);
    const errors = parsed.success
      ? []
      : parsed.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`);

    previewRows.push({
      rowNumber: i + 1,
      type: candidate.type,
      stem: candidate.stem,
      marks: String(candidate.marks),
      valid: errors.length === 0,
      errors,
    });
    if (parsed.success) validItems.push(parsed.data);
  }

  const invalidCount = previewRows.filter((r) => !r.valid).length;
  if (mode === "preview") {
    return NextResponse.json({
      mode: "preview",
      totalRows: previewRows.length,
      validCount: validItems.length,
      invalidCount,
      rows: previewRows,
    });
  }

  if (invalidCount > 0) {
    return apiError(400, "VALIDATION_ERROR", `Fix ${invalidCount} invalid row(s) before import.`);
  }

  await db.$transaction(
    async (tx) => {
      for (const item of validItems) {
        let topicId: string | null = null;
        if (item.topicName?.trim()) {
          const topic = await tx.topic.upsert({
            where: { courseId_name: { courseId, name: item.topicName.trim() } },
            update: {},
            create: { courseId, name: item.topicName.trim() },
            select: { id: true },
          });
          topicId = topic.id;
        }

        const q = await tx.question.create({
          data: {
            courseId,
            topicId,
            authorId: auth.session.user.id,
            type: item.type,
            difficulty: item.difficulty,
            currentVersionNo: 1,
          },
          select: { id: true },
        });

        const correctKeys = new Set(
          (item.correct ?? "")
            .split(/[;,]/)
            .map((k) => k.trim().toUpperCase())
            .filter(Boolean),
        );

        const rawOptions = [
          { key: "A", text: item.optionA ?? "" },
          { key: "B", text: item.optionB ?? "" },
          { key: "C", text: item.optionC ?? "" },
          { key: "D", text: item.optionD ?? "" },
        ].filter((o) => o.text.length > 0);

        await tx.questionVersion.create({
          data: {
            questionId: q.id,
            versionNo: 1,
            stem: sanitizeRichText(item.stem),
            explanation: item.explanation ? sanitizeRichText(item.explanation) : null,
            marks: item.marks,
            negativeMarks: 0,
            options: {
              create: rawOptions.map((opt, sortOrder) => ({
                optionKey: opt.key,
                text: sanitizeRichText(opt.text),
                isCorrect: correctKeys.has(opt.key),
                weight: correctKeys.has(opt.key) ? 100 : 0,
                sortOrder,
              })),
            },
          },
        });
      }
    },
    { timeout: 30_000 },
  );

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "QUESTIONS_IMPORTED",
    entityType: "Course",
    entityId: courseId,
    metaJson: { importedCount: validItems.length },
    request,
  });

  return NextResponse.json({ mode: "commit", importedCount: validItems.length }, { status: 201 });
}
