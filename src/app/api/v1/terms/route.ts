import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf, requireApiRole } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { db } from "@/lib/db";

const createTermSchema = z.object({
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  isCurrent: z.boolean().default(false),
});

export async function GET() {
  const auth = await requireApiRole(["SUPERADMIN", "ADMIN", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const items = await db.term.findMany({
    where: { archivedAt: null },
    orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
    select: {
      id: true,
      code: true,
      name: true,
      startDate: true,
      endDate: true,
      isCurrent: true,
      _count: { select: { sections: true } },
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
  const parsed = createTermSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(parsed.error);

  const startDate = new Date(parsed.data.startDate);
  const endDate = new Date(parsed.data.endDate);
  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    endDate <= startDate
  ) {
    return apiError(400, "VALIDATION_ERROR", "End date must be after start date.");
  }

  const existing = await db.term.findUnique({ where: { code: parsed.data.code } });
  if (existing) return apiError(409, "CONFLICT", "A term with this code already exists.");

  const item = await db.$transaction(async (tx) => {
    if (parsed.data.isCurrent) {
      await tx.term.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
    }
    return tx.term.create({
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        startDate,
        endDate,
        isCurrent: parsed.data.isCurrent,
      },
      select: { id: true, code: true, name: true, startDate: true, endDate: true, isCurrent: true },
    });
  });

  await writeAuditLog({
    actorId: auth.session.user.id,
    action: "TERM_CREATED",
    entityType: "Term",
    entityId: item.id,
    metaJson: { code: item.code, isCurrent: item.isCurrent },
    request,
  });

  return NextResponse.json({ item }, { status: 201 });
}
