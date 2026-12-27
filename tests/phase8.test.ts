import { describe, expect, it } from "vitest";
import { formatEthiopianDate, toEthiopianDate } from "@/lib/calendar-ethiopian";
import { MESSAGES, translate } from "@/lib/i18n/messages";

describe("Phase 8 i18n and Ethiopian calendar", () => {
  it("keeps English and Amharic translation keys in parity", () => {
    const enKeys = Object.keys(MESSAGES.en).sort();
    const amKeys = Object.keys(MESSAGES.am).sort();
    expect(amKeys).toEqual(enKeys);
    expect(translate("en", "auth.signOut")).toBe("Sign out");
    expect(translate("am", "auth.signOut")).toBe("ውጣ");
  });

  it("converts Gregorian dates to Ethiopian calendar accurately", () => {
    // September 11, 2026 = Meskerem 1, 2019 E.C.
    const eth = toEthiopianDate(new Date("2026-09-11T12:00:00Z"));
    expect(eth).toEqual({ year: 2019, month: 1, day: 1 });
    expect(formatEthiopianDate(new Date("2026-09-11T12:00:00Z"), "en")).toBe(
      "Meskerem 1, 2019 E.C.",
    );
    expect(formatEthiopianDate(new Date("2026-09-11T12:00:00Z"), "am")).toBe("መስከረም 1፣ 2019 ዓ.ም");
  });
});
