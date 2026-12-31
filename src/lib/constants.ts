export const COLLEGE_INFO = {
  appName: "WPTC-SC Quiz Portal",
  shortName: "WPTC-SC",
  fullName: "Quiz Portal Management System for ",
  fullNameAm: "Wolkite Polytechnic College and Satellite Campus",
  location: "Wolkite, Gurage Zone, Central Ethiopia Region",
  website: "https://ict.wptc.edu.et/",
  phone: "",
  email: "info@wptc.edu.et",
  timezone: "Africa/Nairobi",
  logoPath: "/logo.png",
} as const;

export const INITIAL_DIVISIONS = [
  {
    code: "DIPLOMA",
    shortName: "Diploma",
    name: "Wolkite Polytechnic College — Diploma Programs",
    nameAm: "ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ — ዲፕሎማ ፕሮግራሞች",
    academicLevel: "DIPLOMA" as const,
    description: "Main Campus TVET and Diploma academic division.",
  },
  {
    code: "DEGREE",
    shortName: "Degree",
    name: "Wolkite Polytechnic College — Satellite Campus Degree Programs",
    nameAm: "ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ — ሳተላይት ካምፓስ ዲግሪ ፕሮግራሞች",
    academicLevel: "DEGREE" as const,
    description: "Satellite Campus undergraduate Degree academic division.",
  },
] as const;

export const INITIAL_CAMPUSES = [
  {
    code: "MAIN",
    divisionCode: "DIPLOMA",
    name: "Main Campus, Wolkite",
    nameAm: "ዋና ካምፓስ፣ ወልቂጤ",
    location: "Wolkite, Gurage Zone, Central Ethiopia Region",
  },
  {
    code: "SATELLITE",
    divisionCode: "DEGREE",
    name: "Satellite Campus",
    nameAm: "ሳተላይት ካምፓስ",
    location: "Wolkite, Gurage Zone, Central Ethiopia Region",
  },
] as const;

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
  timezone: "Africa/Nairobi",
} as const;
