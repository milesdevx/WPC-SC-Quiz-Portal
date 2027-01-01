import { describe, expect, it } from "vitest";
import { getStructureLabels, progressionKindForDivisionCode } from "@/lib/academic-structure";
import {
  campusPrismaFilter,
  canAccessAcademicScope,
  canAccessCampus,
  getAllowedCampusIds,
  type ScopedActor,
} from "@/lib/auth/permissions";
import {
  DEGREE_ACADEMIC_YEARS,
  INITIAL_CAMPUS_STRUCTURES,
  INITIAL_DEPARTMENTS,
  INITIAL_DIVISIONS,
  SAMPLE_MAIN_TVET_CATALOG,
  SAMPLE_SATELLITE_DEGREE_CATALOG,
  TVET_LEVELS,
} from "@/lib/constants";

const TVET_ID = "11111111-1111-4111-8111-111111111101";
const DEGREE_ID = "11111111-1111-4111-8111-111111111102";
const MAIN_CAMPUS_ID = "22222222-2222-4222-8222-222222222201";
const SAT_CAMPUS_ID = "22222222-2222-4222-8222-222222222202";
const DEPT_ICT = "33333333-3333-4333-8333-333333333301";
const DEPT_CS = "33333333-3333-4333-8333-333333333302";

describe("Campus & Academic Structure isolation", () => {
  it("grants SUPERADMIN unrestricted cross-campus and cross-structure access", () => {
    const superadmin: ScopedActor = { role: "SUPERADMIN", departmentId: null };
    expect(getAllowedCampusIds(superadmin)).toBeNull();
    expect(canAccessCampus(superadmin, MAIN_CAMPUS_ID)).toBe(true);
    expect(canAccessCampus(superadmin, SAT_CAMPUS_ID)).toBe(true);
    expect(
      canAccessAcademicScope(superadmin, {
        campusId: SAT_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(true);
  });

  it("isolates campus-scoped ADMIN from other campuses and structures", () => {
    const satDegreeAdmin: ScopedActor = {
      role: "ADMIN",
      campusId: SAT_CAMPUS_ID,
      divisionId: DEGREE_ID,
      assignedCampusIds: [SAT_CAMPUS_ID],
      assignedDivisionIds: [DEGREE_ID],
      assignedScopes: [{ divisionId: DEGREE_ID, campusId: SAT_CAMPUS_ID, departmentId: null }],
      departmentId: null,
    };

    expect(canAccessCampus(satDegreeAdmin, SAT_CAMPUS_ID)).toBe(true);
    expect(canAccessCampus(satDegreeAdmin, MAIN_CAMPUS_ID)).toBe(false);
    expect(campusPrismaFilter(satDegreeAdmin)).toEqual({
      campusId: { in: [SAT_CAMPUS_ID] },
    });
    expect(campusPrismaFilter(satDegreeAdmin, MAIN_CAMPUS_ID)).toEqual({
      campusId: "00000000-0000-0000-0000-000000000000",
    });

    expect(
      canAccessAcademicScope(satDegreeAdmin, {
        campusId: SAT_CAMPUS_ID,
        divisionId: DEGREE_ID,
        departmentId: DEPT_CS,
      }),
    ).toBe(true);
    // Blocked on TVET structure even at Satellite Campus
    expect(
      canAccessAcademicScope(satDegreeAdmin, {
        campusId: SAT_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(false);
    // Blocked on Main Campus
    expect(
      canAccessAcademicScope(satDegreeAdmin, {
        campusId: MAIN_CAMPUS_ID,
        divisionId: DEGREE_ID,
        departmentId: DEPT_CS,
      }),
    ).toBe(false);
  });

  it("allows Satellite Campus TVET when explicitly assigned to ADMIN", () => {
    const satTvetAdmin: ScopedActor = {
      role: "ADMIN",
      campusId: SAT_CAMPUS_ID,
      divisionId: TVET_ID,
      assignedCampusIds: [SAT_CAMPUS_ID],
      assignedDivisionIds: [TVET_ID],
      assignedScopes: [{ divisionId: TVET_ID, campusId: SAT_CAMPUS_ID, departmentId: null }],
      departmentId: null,
    };

    expect(
      canAccessAcademicScope(satTvetAdmin, {
        campusId: SAT_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(true);
    expect(
      canAccessAcademicScope(satTvetAdmin, {
        campusId: MAIN_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(false);
  });

  it("restricts DEPT_HEAD to their own campus and department", () => {
    const head: ScopedActor = {
      role: "DEPT_HEAD",
      campusId: MAIN_CAMPUS_ID,
      divisionId: TVET_ID,
      departmentId: DEPT_ICT,
    };

    expect(
      canAccessAcademicScope(head, {
        campusId: MAIN_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(true);
    expect(
      canAccessAcademicScope(head, {
        campusId: SAT_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_ICT,
      }),
    ).toBe(false);
    expect(
      canAccessAcademicScope(head, {
        campusId: MAIN_CAMPUS_ID,
        divisionId: TVET_ID,
        departmentId: DEPT_CS,
      }),
    ).toBe(false);
  });
});

describe("Academic progression rules & sample catalogs", () => {
  it("maps Degree to Academic Year I-V / Semester and TVET to Level I-V / Term", () => {
    expect(progressionKindForDivisionCode("DEGREE")).toBe("ACADEMIC_YEAR");
    expect(progressionKindForDivisionCode("DIPLOMA")).toBe("TVET_LEVEL");

    const degreeLabels = getStructureLabels("DEGREE");
    expect(degreeLabels.programLabel).toBe("Study Program");
    expect(degreeLabels.levelLabel).toBe("Academic Year");
    expect(degreeLabels.termLabel).toBe("Semester");
    expect(degreeLabels.defaultLevels).toHaveLength(5);

    const tvetLabels = getStructureLabels("DIPLOMA");
    expect(tvetLabels.programLabel).toBe("Occupational Program");
    expect(tvetLabels.levelLabel).toBe("TVET Level");
    expect(tvetLabels.termLabel).toBe("Term / Semester");
    expect(tvetLabels.defaultLevels).toHaveLength(5);
  });

  it("keeps Degree and TVET as academic structures with independent campus defaults", () => {
    expect(INITIAL_DIVISIONS.map((d) => d.shortName)).toEqual(["TVET", "Degree"]);
    expect(INITIAL_DEPARTMENTS).toHaveLength(9);
    expect(DEGREE_ACADEMIC_YEARS).toHaveLength(5);
    expect(TVET_LEVELS).toHaveLength(5);

    expect(INITIAL_CAMPUS_STRUCTURES).toContainEqual({
      campusCode: "MAIN",
      divisionCode: "DIPLOMA",
      isEnabled: true,
    });
    expect(INITIAL_CAMPUS_STRUCTURES).toContainEqual({
      campusCode: "SATELLITE",
      divisionCode: "DEGREE",
      isEnabled: true,
    });
    expect(INITIAL_CAMPUS_STRUCTURES).toContainEqual({
      campusCode: "SATELLITE",
      divisionCode: "DIPLOMA",
      isEnabled: false,
    });
  });

  it("defines editable sample catalogs for Satellite Degree and Main TVET", () => {
    expect(SAMPLE_SATELLITE_DEGREE_CATALOG).toHaveLength(5);
    expect(SAMPLE_SATELLITE_DEGREE_CATALOG.reduce((n, d) => n + d.programs.length, 0)).toBe(9);
    expect(SAMPLE_MAIN_TVET_CATALOG).toHaveLength(8);
    expect(SAMPLE_MAIN_TVET_CATALOG.reduce((n, d) => n + d.programs.length, 0)).toBe(16);
  });
});
