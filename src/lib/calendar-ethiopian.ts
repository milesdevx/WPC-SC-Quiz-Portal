/**
 * Pure TypeScript Gregorian -> Ethiopian calendar converter (no external deps).
 * Uses Julian Day Number conversion accurate across modern academic years.
 */

export const ETHIOPIAN_MONTHS_EN = [
  "Meskerem",
  "Tikimt",
  "Hidar",
  "Tahsas",
  "Tir",
  "Yekatit",
  "Megabit",
  "Miazia",
  "Ginbot",
  "Sene",
  "Hamle",
  "Nehase",
  "Pagume",
] as const;

export const ETHIOPIAN_MONTHS_AM = [
  "መስከረም",
  "ጥቅምት",
  "ኅዳር",
  "ታኅሣሥ",
  "ጥር",
  "የካቲት",
  "መጋቢት",
  "ሚያዝያ",
  "ግንቦት",
  "ሰኔ",
  "ሐምሌ",
  "ነሐሴ",
  "ጳጉሜን",
] as const;

function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

export interface EthiopianDate {
  year: number;
  month: number; // 1..13
  day: number; // 1..30 (or 5/6 for Pagume)
}

export function toEthiopianDate(date: Date): EthiopianDate {
  // Format in Africa/Addis_Ababa so Ethiopian day boundary matches local calendar day.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const gYear = Number(parts.find((p) => p.type === "year")?.value ?? date.getUTCFullYear());
  const gMonth = Number(parts.find((p) => p.type === "month")?.value ?? date.getUTCMonth() + 1);
  const gDay = Number(parts.find((p) => p.type === "day")?.value ?? date.getUTCDate());

  const jdn = gregorianToJdn(gYear, gMonth, gDay);
  const ethEpoch = 1723856; // Meskerem 1, 0001 E.C.
  const r = (jdn - ethEpoch) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year = 4 * Math.floor((jdn - ethEpoch) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;

  return { year, month, day };
}

export function formatEthiopianDate(date: Date, locale: "en" | "am" = "en"): string {
  const eth = toEthiopianDate(date);
  const monthName =
    locale === "am"
      ? (ETHIOPIAN_MONTHS_AM[eth.month - 1] ?? "")
      : (ETHIOPIAN_MONTHS_EN[eth.month - 1] ?? "");
  return locale === "am"
    ? `${monthName} ${eth.day}፣ ${eth.year} ዓ.ም`
    : `${monthName} ${eth.day}, ${eth.year} E.C.`;
}
