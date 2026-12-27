import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";

const createProgramSchema = z.object({
  departmentId: z.string().uuid("Select a department"),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  nameAm: z.string().trim().max(160).optional().or(z.literal("")),
});

export async function GET() {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const items = await db.program.findMany({
    where: {
      archivedAt: null,
      ...(auth.session.user.role === "DEPT_HEAD" && auth.session.user.departmentId
        ? { departmentId: auth.session.user.departmentId }
        : {}),
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      departmentId: true,
      department: { select: { name: true, code: true } },
    },
  });

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN"]);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const parsed = createProgramSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const existing = await db.program.findUnique({ where: { code: parsed.data.code } });
  if (existing) return apiError(409, "CONFLICT", "A program with this code already exists.");

  const item = await db.program.create({
    data: {
      departmentId: parsed.data.departmentId,
      code: parsed.data.code,
      name: parsed.data.name,
      nameAm: parsed.data.nameAm || null,
    },
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      departmentId: true,
      department: { select: { name: true, code: true } },
    },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "PROGRAM_CREATED",
    entityType: "Program",
    entityId: item.id,
    metaJson: { code: item.code },
    request,
  });

  return NextResponse.json({ item }, { status: 201 });
}
