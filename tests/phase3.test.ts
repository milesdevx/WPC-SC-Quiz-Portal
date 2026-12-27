import { describe, expect, it } from "vitest";
import { passwordSchema } from "@/lib/auth/password";
import { csvUserRowSchema, generateTemporaryPassword, parseCsvRecords } from "@/lib/csv-import";

describe("Phase 3 CSV import and password helpers", () => {
  it("parses RFC-4180 CSV with quoted commas and CRLF", () => {
    const csv = 'fullName,role,studentId,departmentCode\r\n"Kebede, Abebe",STUDENT,WPC/1,ICT\r\n';
    const rows = parseCsvRecords(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual(["Kebede, Abebe", "STUDENT", "WPC/1", "ICT"]);
  });

  it("validates CSV user rows and rejects ADMIN/SUPERADMIN import", () => {
    expect(
      csvUserRowSchema.safeParse({
        fullName: "Abebe Kebede",
        role: "STUDENT",
        studentId: "WPC/1",
        departmentCode: "ICT",
      }).success,
    ).toBe(true);

    expect(
      csvUserRowSchema.safeParse({
        fullName: "Evil Admin",
        role: "SUPERADMIN",
        email: "evil@test.local",
        departmentCode: "ICT",
      }).success,
    ).toBe(false);
  });

  it("generates unique strong temporary passwords passing passwordSchema", () => {
    const generated = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const pw = generateTemporaryPassword();
      expect(passwordSchema.safeParse(pw).success).toBe(true);
      generated.add(pw);
    }
    expect(generated.size).toBe(50);
  });
});
