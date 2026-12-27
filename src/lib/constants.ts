export const COLLEGE_INFO = {
  appName: "WPC-SC Quiz Portal",
  shortName: "WPC-SC",
  fullName: "Wolkite Polytechnic College and Satellite Campus",
  fullNameAm: "ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ",
  location: "Wolkite, Gurage Zone, Central Ethiopia Region",
  website: "https://ict.wptc.edu.et/",
  phone: "0113301693",
  email: "info@wptc.edu.et",
  timezone: "Africa/Addis_Ababa",
  logoPath: "/logo.png",
} as const;

export const INITIAL_DEPARTMENTS = [
  {
    code: "ICT",
    name: "ICT",
    nameAm: "ኢንፎርሜሽን ኮሙኒኬሽን ቴክኖሎጂ",
    colorHex: "#1b528c",
  },
  {
    code: "ELEC",
    name: "Electro Technology",
    nameAm: "ኤሌክትሮ ቴክኖሎጂ",
    colorHex: "#b45309",
  },
  {
    code: "PCON",
    name: "Pre-construction",
    nameAm: "ቅድመ ግንባታ",
    colorHex: "#475569",
  },
  {
    code: "CONS",
    name: "Construction",
    nameAm: "ግንባታ",
    colorHex: "#9a3412",
  },
  {
    code: "HOT",
    name: "Hotel & Tourism",
    nameAm: "ሆቴልና ቱሪዝም",
    colorHex: "#0f766e",
  },
  {
    code: "TEXT",
    name: "Textile",
    nameAm: "ጨርቃ ጨርቅ",
    colorHex: "#6d28d9",
  },
  {
    code: "GARM",
    name: "Garment",
    nameAm: "ልብስ ስፌት",
    colorHex: "#be185d",
  },
  {
    code: "METL",
    name: "Metal Manufacturing",
    nameAm: "ብረታ ብረት ማምረቻ",
    colorHex: "#334155",
  },
  {
    code: "AUTO",
    name: "Automotive",
    nameAm: "አውቶሞቲቭ",
    colorHex: "#a61c1c",
  },
] as const;

export const DEFAULT_SYSTEM_SETTINGS = {
  selfRegistrationEnabled: false,
  examGraceSeconds: 10,
  loginMaxFailedAttempts: 5,
  loginLockoutMinutes: 15,
  defaultLocale: "en",
  defaultCalendar: "gregorian",
  timezone: "Africa/Addis_Ababa",
} as const;
