import { describe, expect, it } from "vitest";
import { csvSafeCell, parseCsvRecords } from "@/lib/csv-import";

describe("Phase 3 extras: Amharic UTF-8 BOM & formula injection safety", () => {
  it("parses Amharic UTF-8 CSV with BOM cleanly", () => {
    const csvWithBom =
      "\uFEFFfullName,role,studentId,departmentCode\r\n" +
      "አበበ ከበደ,STUDENT,WPC/AM/001,ICT\r\n" +
      "ትዕግስት አለሙ,INSTRUCTOR,WPC/AM/002,ELEC\r\n";

    const rows = parseCsvRecords(csvWithBom);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.[0]).toBe("fullName");
    expect(rows[1]?.[0]).toBe("አበበ ከበደ");
    expect(rows[2]?.[0]).toBe("ትዕግስት አለሙ");
  });

  it("neutralizes spreadsheet formula injection characters in exported CSV cells", () => {
    expect(csvSafeCell("=CMD|' /C calc'!A0")).toBe(`"'=CMD|' /C calc'!A0"`);
    expect(csvSafeCell("+1+2")).toBe(`"'+1+2"`);
    expect(csvSafeCell("-100")).toBe(`"'-100"`);
    expect(csvSafeCell("@SUM(A1:A2)")).toBe(`"'@SUM(A1:A2)"`);
    expect(csvSafeCell("Normal Name")).toBe(`"Normal Name"`);
    expect(csvSafeCell('Quote "test"')).toBe(`"Quote ""test"""`);
  });
});
