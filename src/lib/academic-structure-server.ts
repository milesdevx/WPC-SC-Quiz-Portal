import { db } from "@/lib/db";

/**
 * Verifies on the server whether an academic structure (Degree / TVET)
 * is enabled at the specified campus.
 */
export async function isStructureEnabledForCampus(
  campusId: string,
  divisionId: string,
): Promise<boolean> {
  const offering = await db.campusAcademicDivision.findUnique({
    where: { campusId_divisionId: { campusId, divisionId } },
    select: { isEnabled: true },
  });
  if (offering) return offering.isEnabled;
  // Backwards-compatible fallback only if join row has not been seeded yet.
  const campus = await db.campus.findUnique({
    where: { id: campusId },
    select: { divisionId: true },
  });
  return campus?.divisionId === divisionId;
}
