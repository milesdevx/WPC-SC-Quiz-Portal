import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { getAllowedDivisionIds } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const allowed = getAllowedDivisionIds(auth.session.user);

  const divisions = await db.academicDivision.findMany({
    where: {
      archivedAt: null,
      isActive: true,
      ...(allowed === null ? {} : { id: { in: allowed } }),
    },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      shortName: true,
      name: true,
      nameAm: true,
      academicLevel: true,
      description: true,
      campuses: {
        where: { archivedAt: null, isActive: true },
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          nameAm: true,
          location: true,
        },
      },
      campusOfferings: {
        where: { isEnabled: true, campus: { archivedAt: null, isActive: true } },
        orderBy: { campus: { code: "asc" } },
        select: {
          isEnabled: true,
          campus: {
            select: {
              id: true,
              code: true,
              name: true,
              location: true,
            },
          },
        },
      },
    },
  });

  return NextResponse.json({ items: divisions });
}
