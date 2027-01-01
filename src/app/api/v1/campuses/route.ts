import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { getAllowedCampusIds, getAllowedDivisionIds } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const allowedCampuses = getAllowedCampusIds(auth.session.user);
  const allowedDivisions = getAllowedDivisionIds(auth.session.user);

  const campuses = await db.campus.findMany({
    where: {
      archivedAt: null,
      isActive: true,
      ...(allowedCampuses === null || allowedCampuses.length === 0
        ? {}
        : { id: { in: allowedCampuses } }),
    },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      location: true,
      divisionId: true,
      structureOfferings: {
        where: allowedDivisions === null ? {} : { divisionId: { in: allowedDivisions } },
        orderBy: { division: { code: "asc" } },
        select: {
          id: true,
          divisionId: true,
          isEnabled: true,
          division: {
            select: {
              id: true,
              code: true,
              shortName: true,
              name: true,
              academicLevel: true,
            },
          },
        },
      },
    },
  });

  return NextResponse.json({ items: campuses });
}
