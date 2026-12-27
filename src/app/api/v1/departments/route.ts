import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";

const createDeptSchema = z.object({
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(2).max(140),
  nameAm: z.string().trim().max(140).optional().or(z.literal("")),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a valid 6-digit hex color")
    .default("#1b528c"),
});

export async function GET(request: Request) {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";

  const where = {
    archivedAt: null,
    ...(auth.session.user.role === "DEPT_HEAD" && auth.session.user.departmentId
      ? { id: auth.session.user.departmentId }
      : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const departments = await db.department.findMany({
    where,
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      nameAm: true,
      colorHex: true,
      createdAt: true,
      _count: { select: { courses: true, programs: true, users: true } },
    },
  });

  return NextResponse.json({ items: departments });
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

  const parsed = createDeptSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const exists = await db.department.findUnique({ where: { code: parsed.data.code } });
  if (exists) {
    return apiError(409, "CONFLICT", "A department with this code already exists.");
  }

  const created = await db.department.create({
    data: {
      code: parsed.data.code,
      name: parsed.data.name,
      nameAm: parsed.data.nameAm || null,
      colorHex: parsed.data.colorHex,
    },
    select: { id: true, code: true, name: true, nameAm: true, colorHex: true },
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "DEPARTMENT_CREATED",
    entityType: "Department",
    entityId: created.id,
    metaJson: { code: created.code, name: created.name },
    request,
  });

  return NextResponse.json({ item: created }, { status: 201 });
}
