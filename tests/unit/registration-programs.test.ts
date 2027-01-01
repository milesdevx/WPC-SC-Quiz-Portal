import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockWriteAuditLog, mockRequireApiRole, mockCheckCsrf, mockHashPassword } =
  vi.hoisted(() => ({
    mockDb: {
      setting: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        upsert: vi.fn(),
      },
      program: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
      },
      term: {
        findFirst: vi.fn(),
      },
      section: {
        findFirst: vi.fn(),
      },
      user: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      enrollment: {
        create: vi.fn(),
      },
      $transaction: vi.fn(),
    },
    mockWriteAuditLog: vi.fn().mockResolvedValue(undefined),
    mockRequireApiRole: vi.fn(),
    mockCheckCsrf: vi.fn().mockReturnValue(null),
    mockHashPassword: vi.fn().mockResolvedValue("hashed-pw"),
  }));

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth/audit", () => ({ writeAuditLog: mockWriteAuditLog }));
vi.mock("@/lib/auth/api-guard", () => ({
  requireApiRole: mockRequireApiRole,
  checkCsrf: mockCheckCsrf,
}));
vi.mock("@/lib/auth/password", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/password")>("@/lib/auth/password");
  return {
    ...actual,
    hashPassword: mockHashPassword,
  };
});

import { POST as registerPost } from "@/app/api/v1/auth/register/route";
import { PATCH as settingsPatch } from "@/app/api/v1/super/settings/route";
import {
  ALLOWED_REGISTRATION_PROGRAMS_KEY,
  activeProgramWhere,
  parseAllowedProgramIds,
  SELF_REGISTRATION_KEY,
} from "@/lib/auth/settings";

const PROG_1 = "11111111-1111-4111-8111-111111111111";
const PROG_2 = "22222222-2222-4222-8222-222222222222";
const DEPT_1 = "33333333-3333-4333-8333-333333333333";
const DEPT_OTHER = "44444444-4444-4444-8444-444444444444";
const LEVEL_1 = "55555555-5555-4555-8555-555555555555";
const CAMPUS_1 = "66666666-6666-4666-8666-666666666666";
const DIV_1 = "77777777-7777-4777-8777-777777777777";
const TERM_1 = "88888888-8888-4888-8888-888888888888";
const SECTION_1 = "99999999-9999-4999-8999-999999999999";

describe("Registration program settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApiRole.mockResolvedValue({
      session: { user: { id: "super-1", role: "SUPERADMIN" } },
      error: null,
    });
    mockCheckCsrf.mockReturnValue(null);
    mockDb.$transaction.mockImplementation(async (cb: (tx: typeof mockDb) => Promise<unknown>) =>
      cb(mockDb),
    );
  });

  it("parses and deduplicates valid UUIDs from setting JSON", () => {
    expect(parseAllowedProgramIds(null)).toEqual([]);
    expect(parseAllowedProgramIds("not-an-array")).toEqual([]);
    expect(parseAllowedProgramIds([PROG_1, "invalid", PROG_1, 123, ` ${PROG_2} `])).toEqual([
      PROG_1,
      PROG_2,
    ]);
  });

  it("builds activeProgramWhere excluding archived and inactive parents", () => {
    expect(activeProgramWhere()).toEqual({
      archivedAt: null,
      department: { archivedAt: null },
      AND: [
        { OR: [{ divisionId: null }, { division: { archivedAt: null, isActive: true } }] },
        { OR: [{ campusId: null }, { campus: { archivedAt: null, isActive: true } }] },
      ],
    });
  });

  it("rejects inactive or unknown program IDs in PATCH /api/v1/super/settings", async () => {
    mockDb.setting.findMany.mockResolvedValue([]);
    mockDb.program.findMany.mockResolvedValue([{ id: PROG_1, code: "IT", name: "IT" }]);

    const req = new Request("http://10.197.3.32/api/v1/super/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowedProgramIds: [PROG_1, PROG_2] }),
    });
    const res = await settingsPatch(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error.code).toBe("VALIDATION_ERROR");
    expect(mockDb.setting.upsert).not.toHaveBeenCalled();
    expect(mockWriteAuditLog).not.toHaveBeenCalled();
  });

  it("saves valid program selections and writes an audit log entry", async () => {
    const now = new Date();
    mockDb.setting.findMany.mockResolvedValue([
      { key: SELF_REGISTRATION_KEY, valueJson: false, updatedAt: now },
      { key: ALLOWED_REGISTRATION_PROGRAMS_KEY, valueJson: [PROG_1], updatedAt: now },
    ]);
    mockDb.program.findMany.mockResolvedValue([
      { id: PROG_1, code: "IT", name: "Information Technology" },
      { id: PROG_2, code: "CS", name: "Computer Science" },
    ]);
    mockDb.setting.upsert.mockResolvedValue({
      valueJson: [PROG_1, PROG_2],
      updatedAt: now,
    });

    const req = new Request("http://10.197.3.32/api/v1/super/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowedProgramIds: [PROG_1, PROG_2, PROG_1] }),
    });
    const res = await settingsPatch(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.allowedProgramIds).toEqual([PROG_1, PROG_2]);
    expect(mockWriteAuditLog).toHaveBeenCalledOnce();
    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "SETTING_UPDATED",
        entityType: "Setting",
        entityId: ALLOWED_REGISTRATION_PROGRAMS_KEY,
        metaJson: expect.objectContaining({
          previousCount: 1,
          nextCount: 2,
          enabledPrograms: ["Information Technology", "Computer Science"],
        }),
      }),
    );
  });

  it("blocks public registration when self-registration is disabled even if programs are set", async () => {
    mockDb.setting.findUnique.mockResolvedValueOnce({ valueJson: false });

    const req = new Request("http://10.197.3.32/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Abebe Kebede",
        studentId: "STU-001",
        programId: PROG_1,
        levelId: LEVEL_1,
        password: "Password1",
        confirmPassword: "Password1",
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(403);
    expect(mockDb.user.create).not.toHaveBeenCalled();
  });

  it("rejects unauthorized program selection on public registration", async () => {
    mockDb.setting.findUnique
      .mockResolvedValueOnce({ valueJson: true })
      .mockResolvedValueOnce({ valueJson: [PROG_1] });

    const req = new Request("http://10.197.3.32/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Abebe Kebede",
        studentId: "STU-001",
        programId: PROG_2,
        levelId: LEVEL_1,
        password: "Password1",
        confirmPassword: "Password1",
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(400);
    expect(mockDb.user.create).not.toHaveBeenCalled();
  });

  it("rejects mismatched department sent with an authorized program", async () => {
    mockDb.setting.findUnique
      .mockResolvedValueOnce({ valueJson: true })
      .mockResolvedValueOnce({ valueJson: [PROG_1] });
    mockDb.program.findFirst.mockResolvedValue({
      id: PROG_1,
      name: "Information Technology",
      campusId: CAMPUS_1,
      divisionId: DIV_1,
      departmentId: DEPT_1,
      levels: [{ id: LEVEL_1 }],
    });

    const req = new Request("http://10.197.3.32/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Abebe Kebede",
        studentId: "STU-001",
        programId: PROG_1,
        departmentId: DEPT_OTHER,
        levelId: LEVEL_1,
        password: "Password1",
        confirmPassword: "Password1",
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(400);
    expect(mockDb.user.create).not.toHaveBeenCalled();
  });

  it("registers a student with authoritative program fields and optional section enrollment", async () => {
    mockDb.setting.findUnique
      .mockResolvedValueOnce({ valueJson: true })
      .mockResolvedValueOnce({ valueJson: [PROG_1] });
    mockDb.program.findFirst.mockResolvedValue({
      id: PROG_1,
      name: "Information Technology",
      campusId: CAMPUS_1,
      divisionId: DIV_1,
      departmentId: DEPT_1,
      levels: [{ id: LEVEL_1 }],
    });
    mockDb.term.findFirst.mockResolvedValue({
      id: TERM_1,
      campusId: CAMPUS_1,
      divisionId: DIV_1,
    });
    mockDb.section.findFirst.mockResolvedValue({
      id: SECTION_1,
      termId: TERM_1,
      levelId: LEVEL_1,
      capacity: 40,
      _count: { enrollments: 10 },
    });
    mockDb.user.findFirst.mockResolvedValue(null);
    mockDb.user.create.mockResolvedValue({
      id: "user-1",
      studentId: "STU-001",
      fullName: "Abebe Kebede",
      status: "PENDING_APPROVAL",
    });
    mockDb.enrollment.create.mockResolvedValue({ id: "enr-1" });

    const req = new Request("http://10.197.3.32/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Abebe Kebede",
        studentId: "STU-001",
        programId: PROG_1,
        levelId: LEVEL_1,
        termId: TERM_1,
        sectionId: SECTION_1,
        password: "Password1",
        confirmPassword: "Password1",
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(201);
    expect(mockDb.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          campusId: CAMPUS_1,
          divisionId: DIV_1,
          departmentId: DEPT_1,
          programId: PROG_1,
          levelId: LEVEL_1,
          status: "PENDING_APPROVAL",
        }),
      }),
    );
    expect(mockDb.enrollment.create).toHaveBeenCalledWith({
      data: { studentId: "user-1", sectionId: SECTION_1 },
    });
    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "AUTH_STUDENT_REGISTERED",
        metaJson: expect.objectContaining({
          programId: PROG_1,
          sectionId: SECTION_1,
        }),
      }),
    );
  });
});
