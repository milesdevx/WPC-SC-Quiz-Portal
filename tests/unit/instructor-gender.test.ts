import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRequireApiAuth, mockRequireApiRole, mockCheckCsrf, mockWriteAuditLog } =
  vi.hoisted(() => ({
    mockDb: {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      userDivisionAssignment: {
        upsert: vi.fn(),
      },
      session: {
        updateMany: vi.fn(),
      },
      department: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
      },
      $transaction: vi.fn(),
    },
    mockRequireApiAuth: vi.fn(),
    mockRequireApiRole: vi.fn(),
    mockCheckCsrf: vi.fn().mockReturnValue(null),
    mockWriteAuditLog: vi.fn().mockResolvedValue(undefined),
  }));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiAuth: mockRequireApiAuth,
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));
vi.mock("@/lib/auth/audit", () => ({
  writeAuditLog: mockWriteAuditLog,
}));

import { GET as getProfile, PATCH as patchProfile } from "@/app/api/v1/profile/route";
import { PATCH as patchUser } from "@/app/api/v1/users/[id]/route";
import { resolveCompanionName } from "@/lib/i18n/exam-messages";

const INST_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";

describe("Instructor gender support & companion naming", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckCsrf.mockReturnValue(null);
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockDb) => unknown) =>
      fn(mockDb),
    );
    mockRequireApiAuth.mockResolvedValue({
      session: {
        user: {
          id: INST_ID,
          role: "INSTRUCTOR",
          hasGlobalAccess: false,
          divisionId: null,
        },
      },
      error: null,
    });
    mockRequireApiRole.mockResolvedValue({
      session: {
        user: {
          id: ADMIN_ID,
          role: "SUPERADMIN",
          hasGlobalAccess: true,
          divisionId: null,
          divisionIds: [],
          departmentIds: [],
        },
      },
      error: null,
    });
  });

  it("maps MALE, FEMALE, and null to the expected companion names", () => {
    expect(resolveCompanionName("MALE")).toBe("ፈታኝ");
    expect(resolveCompanionName("FEMALE")).toBe("ፈቷኛ");
    expect(resolveCompanionName(null)).toBe("WPTC AI");
  });

  it("returns the signed-in user's gender and resolved companion name from GET /api/v1/profile", async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({
      id: INST_ID,
      role: "INSTRUCTOR",
      fullName: "Instructor A",
      gender: "FEMALE",
    });

    const res = await getProfile();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      profile: { gender: string | null; companionName: string };
    };
    expect(body.profile.gender).toBe("FEMALE");
    expect(body.profile.companionName).toBe("ፈቷኛ");
  });

  it("updates own gender via PATCH /api/v1/profile and writes an audit log", async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({ id: INST_ID, gender: null });
    mockDb.user.update.mockResolvedValueOnce({
      id: INST_ID,
      role: "INSTRUCTOR",
      fullName: "Instructor A",
      gender: "MALE",
    });

    const req = new Request("http://localhost/api/v1/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gender: "MALE" }),
    });
    const res = await patchProfile(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      profile: { gender: string | null; companionName: string };
    };
    expect(body.profile.gender).toBe("MALE");
    expect(body.profile.companionName).toBe("ፈታኝ");
    expect(mockDb.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: INST_ID },
        data: { gender: "MALE" },
      }),
    );
    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: INST_ID,
        action: "PROFILE_UPDATED",
        entityId: INST_ID,
        metaJson: {
          changes: {
            gender: { previous: null, next: "MALE" },
          },
        },
      }),
    );
  });

  it("rejects invalid gender values on PATCH /api/v1/profile", async () => {
    const req = new Request("http://localhost/api/v1/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gender: "UNKNOWN" }),
    });
    const res = await patchProfile(req);
    expect(res.status).toBe(400);
    expect(mockDb.user.update).not.toHaveBeenCalled();
  });

  it("allows clearing own gender back to null via PATCH /api/v1/profile", async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({ id: INST_ID, gender: "FEMALE" });
    mockDb.user.update.mockResolvedValueOnce({
      id: INST_ID,
      role: "INSTRUCTOR",
      fullName: "Instructor A",
      gender: null,
    });

    const req = new Request("http://localhost/api/v1/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gender: null }),
    });
    const res = await patchProfile(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      profile: { gender: string | null; companionName: string };
    };
    expect(body.profile.gender).toBeNull();
    expect(body.profile.companionName).toBe("WPTC AI");
  });

  it("allows authorized admins to update instructor gender via PATCH /api/v1/users/[id]", async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({
      id: INST_ID,
      role: "INSTRUCTOR",
      gender: "MALE",
      status: "ACTIVE",
      divisionId: null,
      campusId: null,
      departmentId: null,
      hasGlobalAccess: false,
    });
    mockDb.user.update.mockResolvedValueOnce({
      id: INST_ID,
      fullName: "Instructor A",
      username: "inst1",
      email: "inst1@example.edu",
      studentId: null,
      employeeId: "EMP01",
      gender: "FEMALE",
      status: "ACTIVE",
      role: "INSTRUCTOR",
      hasGlobalAccess: false,
      divisionId: null,
      campusId: null,
      departmentId: null,
      programId: null,
      levelId: null,
      division: null,
      campus: null,
      department: null,
      program: null,
    });

    const req = new Request(`http://localhost/api/v1/users/${INST_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gender: "FEMALE" }),
    });
    const res = await patchUser(req, { params: Promise.resolve({ id: INST_ID }) });
    expect(res.status).toBe(200);
    expect(mockDb.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: INST_ID },
        data: expect.objectContaining({ gender: "FEMALE" }),
      }),
    );
    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "USER_UPDATED",
        entityId: INST_ID,
        metaJson: expect.objectContaining({
          gender: "FEMALE",
          previousGender: "MALE",
        }),
      }),
    );
  });

  it("rejects invalid gender values on PATCH /api/v1/users/[id]", async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({
      id: INST_ID,
      role: "INSTRUCTOR",
      gender: null,
      status: "ACTIVE",
      divisionId: null,
      campusId: null,
      departmentId: null,
      hasGlobalAccess: false,
    });

    const req = new Request(`http://localhost/api/v1/users/${INST_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gender: "INVALID" }),
    });
    const res = await patchUser(req, { params: Promise.resolve({ id: INST_ID }) });
    expect(res.status).toBe(400);
    expect(mockDb.user.update).not.toHaveBeenCalled();
  });
});
