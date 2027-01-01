export const COLLEGE_INFO = {
  appName: "WPTC-SC Quiz Portal",
  shortName: "WPTC-SC",
  fullName: "Wolkite Polytechnic College & Satellite Campus",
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
    shortName: "TVET",
    name: "TVET Programs",
    nameAm: null,
    academicLevel: "DIPLOMA" as const,
    description: "TVET occupational programs with Level I-V progression.",
  },
  {
    code: "DEGREE",
    shortName: "Degree",
    name: "Degree Programs",
    nameAm: null,
    academicLevel: "DEGREE" as const,
    description: "Undergraduate Degree programs with Academic Year I-V progression.",
  },
] as const;

export const INITIAL_CAMPUS_STRUCTURES = [
  { campusCode: "MAIN", divisionCode: "DIPLOMA", isEnabled: true },
  { campusCode: "SATELLITE", divisionCode: "DEGREE", isEnabled: true },
  { campusCode: "SATELLITE", divisionCode: "DIPLOMA", isEnabled: false },
  { campusCode: "MAIN", divisionCode: "DEGREE", isEnabled: false },
] as const;

export const DEGREE_ACADEMIC_YEARS = [
  { rank: 1, name: "Year I", kind: "ACADEMIC_YEAR" as const },
  { rank: 2, name: "Year II", kind: "ACADEMIC_YEAR" as const },
  { rank: 3, name: "Year III", kind: "ACADEMIC_YEAR" as const },
  { rank: 4, name: "Year IV", kind: "ACADEMIC_YEAR" as const },
  { rank: 5, name: "Year V", kind: "ACADEMIC_YEAR" as const },
] as const;

export const TVET_LEVELS = [
  { rank: 1, name: "Level I", kind: "TVET_LEVEL" as const },
  { rank: 2, name: "Level II", kind: "TVET_LEVEL" as const },
  { rank: 3, name: "Level III", kind: "TVET_LEVEL" as const },
  { rank: 4, name: "Level IV", kind: "TVET_LEVEL" as const },
  { rank: 5, name: "Level V", kind: "TVET_LEVEL" as const },
] as const;

export const SAMPLE_SATELLITE_DEGREE_CATALOG = [
  {
    code: "SAT-DEG-COMP",
    name: "Computing",
    colorHex: "#1b528c",
    programs: [
      { code: "SAT-DEG-CS", name: "Computer Science", maxRank: 4 },
      { code: "SAT-DEG-IT", name: "Information Technology", maxRank: 4 },
    ],
  },
  {
    code: "SAT-DEG-BUS",
    name: "Business",
    colorHex: "#0f766e",
    programs: [
      { code: "SAT-DEG-ACFN", name: "Accounting and Finance", maxRank: 3 },
      { code: "SAT-DEG-MGMT", name: "Management", maxRank: 3 },
    ],
  },
  {
    code: "SAT-DEG-EDU",
    name: "Education",
    colorHex: "#6d28d9",
    programs: [{ code: "SAT-DEG-EDPM", name: "Educational Planning and Management", maxRank: 4 }],
  },
  {
    code: "SAT-DEG-ENG",
    name: "Engineering",
    colorHex: "#b45309",
    programs: [
      { code: "SAT-DEG-CENG", name: "Civil Engineering", maxRank: 5 },
      { code: "SAT-DEG-EENG", name: "Electrical Engineering", maxRank: 5 },
    ],
  },
  {
    code: "SAT-DEG-NSCI",
    name: "Natural Sciences",
    colorHex: "#334155",
    programs: [
      { code: "SAT-DEG-MATH", name: "Mathematics", maxRank: 4 },
      { code: "SAT-DEG-BIOL", name: "Biology", maxRank: 4 },
    ],
  },
] as const;

export const SAMPLE_MAIN_TVET_CATALOG = [
  {
    code: "MAIN-TVET-ICT",
    name: "ICT",
    colorHex: "#1b528c",
    programs: [
      { code: "MAIN-TVET-HW", name: "Computer Hardware", maxRank: 4 },
      { code: "MAIN-TVET-NET", name: "Networking", maxRank: 4 },
      { code: "MAIN-TVET-SWD", name: "Software Development", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-ELEC",
    name: "Electrical",
    colorHex: "#b45309",
    programs: [
      { code: "MAIN-TVET-EINST", name: "Electrical Installation", maxRank: 4 },
      { code: "MAIN-TVET-ELTR", name: "Electronics", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-AUTO",
    name: "Automotive",
    colorHex: "#a61c1c",
    programs: [{ code: "MAIN-TVET-ASVC", name: "Automotive Servicing", maxRank: 4 }],
  },
  {
    code: "MAIN-TVET-CONS",
    name: "Construction",
    colorHex: "#9a3412",
    programs: [
      { code: "MAIN-TVET-BCON", name: "Building Construction", maxRank: 4 },
      { code: "MAIN-TVET-RCON", name: "Road Construction", maxRank: 4 },
      { code: "MAIN-TVET-SURV", name: "Surveying", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-MANU",
    name: "Manufacturing",
    colorHex: "#334155",
    programs: [
      { code: "MAIN-TVET-MFAB", name: "Metal Fabrication", maxRank: 4 },
      { code: "MAIN-TVET-MACH", name: "Machining", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-TEXT",
    name: "Textile",
    colorHex: "#6d28d9",
    programs: [
      { code: "MAIN-TVET-GARP", name: "Garment Production", maxRank: 4 },
      { code: "MAIN-TVET-TEXP", name: "Textile Production", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-HOSP",
    name: "Hospitality",
    colorHex: "#0f766e",
    programs: [
      { code: "MAIN-TVET-HOTO", name: "Hotel Operations", maxRank: 4 },
      { code: "MAIN-TVET-FB", name: "Food and Beverage", maxRank: 4 },
    ],
  },
  {
    code: "MAIN-TVET-FURN",
    name: "Furniture",
    colorHex: "#92400e",
    programs: [{ code: "MAIN-TVET-FURM", name: "Furniture Making", maxRank: 4 }],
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

export const INITIAL_DEGREE_DEPARTMENTS = [
  {
    code: "DEG-IT",
    name: "Information Technology",
    colorHex: "#1b528c",
  },
  {
    code: "DEG-ELEC",
    name: "Electro-Technology",
    colorHex: "#b45309",
  },
  {
    code: "DEG-AUTO",
    name: "Automotive Servicing",
    colorHex: "#a61c1c",
  },
  {
    code: "DEG-RCON",
    name: "Road Construction",
    colorHex: "#9a3412",
  },
  {
    code: "DEG-SURV",
    name: "Surveying and Drafting",
    colorHex: "#475569",
  },
  {
    code: "DEG-TXGM",
    name: "Textile and Garment",
    colorHex: "#6d28d9",
  },
  {
    code: "DEG-MENG",
    name: "Metals and Engineering",
    colorHex: "#334155",
  },
  {
    code: "DEG-TXPR",
    name: "Textile Production",
    colorHex: "#0f766e",
  },
  {
    code: "DEG-LTHR",
    name: "Leather Production",
    colorHex: "#7c2d12",
  },
  {
    code: "DEG-FURN",
    name: "Furniture Making",
    colorHex: "#92400e",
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
