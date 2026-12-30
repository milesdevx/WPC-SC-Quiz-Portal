import { describe, expect, it } from "vitest";
import {
  canAccessDepartmentScoped,
  canAccessDivision,
  divisionPrismaFilter,
  getAllowedDivisionIds,
  hasGlobalDivisionAccess,
} from "@/lib/auth/permissions";

const DIPLOMA_ID = "11111111-1111-4111-8111-111111111101";
const DEGREE_ID = "11111111-1111-4111-8111-111111111102";
const DEPT_ICT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEPT_CS = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("dual academic division permissions", () => {
  it("allows SUPERADMIN access to both Diploma and Degree divisions", () => {
    const superadmin = { role: "SUPERADMIN" as const, departmentId: null };
    expect(hasGlobalDivisionAccess(superadmin)).toBe(true);
    expect(getAllowedDivisionIds(superadmin)).toBeNull();
    expect(canAccessDivision(superadmin, DIPLOMA_ID)).toBe(true);
    expect(canAccessDivision(superadmin, DEGREE_ID)).toBe(true);
    expect(divisionPrismaFilter(superadmin)).toEqual({});
    expect(divisionPrismaFilter(superadmin, DEGREE_ID)).toEqual({ divisionId: DEGREE_ID });
  });

  it("allows global ADMIN access to both divisions only when explicitly granted", () => {
    const globalAdmin = {
      role: "ADMIN" as const,
      hasGlobalAccess: true,
      departmentId: null,
    };
    expect(hasGlobalDivisionAccess(globalAdmin)).toBe(true);
    expect(canAccessDivision(globalAdmin, DIPLOMA_ID)).toBe(true);
    expect(canAccessDivision(globalAdmin, DEGREE_ID)).toBe(true);
  });

  it("blocks Diploma ADMIN from accessing Degree records", () => {
    const diplomaAdmin = {
      role: "ADMIN" as const,
      hasGlobalAccess: false,
      divisionId: DIPLOMA_ID,
      assignedDivisionIds: [DIPLOMA_ID],
      departmentId: null,
    };
    expect(hasGlobalDivisionAccess(diplomaAdmin)).toBe(false);
    expect(canAccessDivision(diplomaAdmin, DIPLOMA_ID)).toBe(true);
    expect(canAccessDivision(diplomaAdmin, DEGREE_ID)).toBe(false);
    expect(divisionPrismaFilter(diplomaAdmin, DEGREE_ID)).toEqual({
      divisionId: "00000000-0000-0000-0000-000000000000",
    });
  });

  it("blocks Degree ADMIN from accessing Diploma records", () => {
    const degreeAdmin = {
      role: "ADMIN" as const,
      hasGlobalAccess: false,
      divisionId: DEGREE_ID,
      assignedDivisionIds: [DEGREE_ID],
      departmentId: null,
    };
    expect(canAccessDivision(degreeAdmin, DEGREE_ID)).toBe(true);
    expect(canAccessDivision(degreeAdmin, DIPLOMA_ID)).toBe(false);
    expect(canAccessDepartmentScoped(degreeAdmin, DEPT_ICT, DIPLOMA_ID)).toBe(false);
    expect(canAccessDepartmentScoped(degreeAdmin, DEPT_CS, DEGREE_ID)).toBe(true);
  });

  it("fails closed for an ADMIN with no division assigned and no global flag", () => {
    const unscopedAdmin = {
      role: "ADMIN" as const,
      hasGlobalAccess: false,
      divisionId: null,
      assignedDivisionIds: [],
      departmentId: null,
    };
    expect(getAllowedDivisionIds(unscopedAdmin)).toEqual([]);
    expect(canAccessDivision(unscopedAdmin, DIPLOMA_ID)).toBe(false);
    expect(canAccessDivision(unscopedAdmin, DEGREE_ID)).toBe(false);
    expect(divisionPrismaFilter(unscopedAdmin)).toEqual({
      divisionId: "00000000-0000-0000-0000-000000000000",
    });
  });

  it("restricts DEPT_HEAD to their own department and division", () => {
    const diplomaIctHead = {
      role: "DEPT_HEAD" as const,
      divisionId: DIPLOMA_ID,
      departmentId: DEPT_ICT,
    };
    expect(canAccessDepartmentScoped(diplomaIctHead, DEPT_ICT, DIPLOMA_ID)).toBe(true);
    expect(canAccessDepartmentScoped(diplomaIctHead, DEPT_CS, DIPLOMA_ID)).toBe(false);
    expect(canAccessDepartmentScoped(diplomaIctHead, DEPT_ICT, DEGREE_ID)).toBe(false);
  });

  it("supports a single user assigned to multiple divisions without duplicate accounts", () => {
    const dualAdmin = {
      role: "ADMIN" as const,
      hasGlobalAccess: false,
      divisionId: DIPLOMA_ID,
      assignedDivisionIds: [DIPLOMA_ID, DEGREE_ID],
      departmentId: null,
    };
    expect(canAccessDivision(dualAdmin, DIPLOMA_ID)).toBe(true);
    expect(canAccessDivision(dualAdmin, DEGREE_ID)).toBe(true);
    expect(divisionPrismaFilter(dualAdmin)).toEqual({
      divisionId: { in: [DIPLOMA_ID, DEGREE_ID] },
    });
  });
});
