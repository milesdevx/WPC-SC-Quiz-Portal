-- Dual Academic Divisions, Campuses & Multi-Division User Assignments
-- Safe, additive, idempotent migration: preserves all existing Diploma data.
-- Existing records are backfilled to DIPLOMA / MAIN campus ONLY.

-- 1. Create AcademicLevel enum
CREATE TYPE "AcademicLevel" AS ENUM ('DIPLOMA', 'DEGREE');

-- 2. Create AcademicDivision table
CREATE TABLE "AcademicDivision" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "shortName" VARCHAR(60) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "nameAm" VARCHAR(180),
    "academicLevel" "AcademicLevel" NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademicDivision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AcademicDivision_code_key" ON "AcademicDivision"("code");
CREATE INDEX "AcademicDivision_academicLevel_idx" ON "AcademicDivision"("academicLevel");
CREATE INDEX "AcademicDivision_archivedAt_idx" ON "AcademicDivision"("archivedAt");

-- 3. Create Campus table
CREATE TABLE "Campus" (
    "id" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "nameAm" VARCHAR(140),
    "location" VARCHAR(180),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Campus_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Campus_code_key" ON "Campus"("code");
CREATE INDEX "Campus_divisionId_idx" ON "Campus"("divisionId");
CREATE INDEX "Campus_archivedAt_idx" ON "Campus"("archivedAt");

ALTER TABLE "Campus"
    ADD CONSTRAINT "Campus_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Create UserDivisionAssignment table
CREATE TABLE "UserDivisionAssignment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "campusId" UUID,
    "departmentId" UUID,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserDivisionAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserDivisionAssignment_userId_divisionId_key" ON "UserDivisionAssignment"("userId", "divisionId");
CREATE INDEX "UserDivisionAssignment_userId_idx" ON "UserDivisionAssignment"("userId");
CREATE INDEX "UserDivisionAssignment_divisionId_idx" ON "UserDivisionAssignment"("divisionId");
CREATE INDEX "UserDivisionAssignment_campusId_idx" ON "UserDivisionAssignment"("campusId");
CREATE INDEX "UserDivisionAssignment_departmentId_idx" ON "UserDivisionAssignment"("departmentId");

-- 5. Alter User table
ALTER TABLE "User"
    ADD COLUMN "username" VARCHAR(64),
    ADD COLUMN "hasGlobalAccess" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "divisionId" UUID,
    ADD COLUMN "campusId" UUID,
    ADD COLUMN "programId" UUID,
    ADD COLUMN "levelId" UUID;

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE INDEX "User_divisionId_idx" ON "User"("divisionId");
CREATE INDEX "User_campusId_idx" ON "User"("campusId");
CREATE INDEX "User_programId_idx" ON "User"("programId");
CREATE INDEX "User_levelId_idx" ON "User"("levelId");

-- 6. Alter Department table
ALTER TABLE "Department"
    ADD COLUMN "divisionId" UUID,
    ADD COLUMN "campusId" UUID;

CREATE INDEX "Department_divisionId_idx" ON "Department"("divisionId");
CREATE INDEX "Department_campusId_idx" ON "Department"("campusId");

-- 7. Alter Program table
ALTER TABLE "Program"
    ADD COLUMN "divisionId" UUID;

CREATE INDEX "Program_divisionId_idx" ON "Program"("divisionId");

-- 8. Alter Course table
ALTER TABLE "Course"
    ADD COLUMN "divisionId" UUID,
    ADD COLUMN "campusId" UUID;

CREATE INDEX "Course_divisionId_idx" ON "Course"("divisionId");
CREATE INDEX "Course_campusId_idx" ON "Course"("campusId");

-- 9. Add foreign keys
ALTER TABLE "UserDivisionAssignment"
    ADD CONSTRAINT "UserDivisionAssignment_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserDivisionAssignment"
    ADD CONSTRAINT "UserDivisionAssignment_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "UserDivisionAssignment"
    ADD CONSTRAINT "UserDivisionAssignment_campusId_fkey"
    FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "UserDivisionAssignment"
    ADD CONSTRAINT "UserDivisionAssignment_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "Department"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "User"
    ADD CONSTRAINT "User_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "User"
    ADD CONSTRAINT "User_campusId_fkey"
    FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "User"
    ADD CONSTRAINT "User_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "Program"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "User"
    ADD CONSTRAINT "User_levelId_fkey"
    FOREIGN KEY ("levelId") REFERENCES "Level"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Department"
    ADD CONSTRAINT "Department_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Department"
    ADD CONSTRAINT "Department_campusId_fkey"
    FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Program"
    ADD CONSTRAINT "Program_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Course"
    ADD CONSTRAINT "Course_divisionId_fkey"
    FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Course"
    ADD CONSTRAINT "Course_campusId_fkey"
    FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- 10. Seed the two official Academic Divisions and Campuses (idempotent)
INSERT INTO "AcademicDivision" ("id", "code", "shortName", "name", "nameAm", "academicLevel", "description", "isActive")
VALUES
    ('11111111-1111-4111-8111-111111111101', 'DIPLOMA', 'Diploma', 'Wolkite Polytechnic College — Diploma Programs', 'ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ — ዲፕሎማ ፕሮግራሞች', 'DIPLOMA', 'Main Campus TVET and Diploma academic division.', true),
    ('11111111-1111-4111-8111-111111111102', 'DEGREE', 'Degree', 'Wolkite Polytechnic College — Satellite Campus Degree Programs', 'ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ — ሳተላይት ካምፓስ ዲግሪ ፕሮግራሞች', 'DEGREE', 'Satellite Campus undergraduate Degree academic division.', true)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Campus" ("id", "divisionId", "code", "name", "nameAm", "location", "isActive")
SELECT '22222222-2222-4222-8222-222222222201', d."id", 'MAIN', 'Main Campus, Wolkite', 'ዋና ካምፓስ፣ ወልቂጤ', 'Wolkite, Gurage Zone, Central Ethiopia Region', true
FROM "AcademicDivision" d WHERE d."code" = 'DIPLOMA'
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Campus" ("id", "divisionId", "code", "name", "nameAm", "location", "isActive")
SELECT '22222222-2222-4222-8222-222222222202', d."id", 'SATELLITE', 'Satellite Campus', 'ሳተላይት ካምፓስ', 'Wolkite, Gurage Zone, Central Ethiopia Region', true
FROM "AcademicDivision" d WHERE d."code" = 'DEGREE'
ON CONFLICT ("code") DO NOTHING;

-- 11. Backfill existing records to DIPLOMA / MAIN Campus ONLY (never Degree)
UPDATE "Department" d
SET "divisionId" = div."id",
    "campusId" = c."id"
FROM "AcademicDivision" div
JOIN "Campus" c ON c."code" = 'MAIN'
WHERE div."code" = 'DIPLOMA'
  AND d."divisionId" IS NULL;

UPDATE "Program" p
SET "divisionId" = COALESCE(dept."divisionId", div."id")
FROM "Department" dept
JOIN "AcademicDivision" div ON div."code" = 'DIPLOMA'
WHERE p."departmentId" = dept."id"
  AND p."divisionId" IS NULL;

UPDATE "Course" co
SET "divisionId" = COALESCE(dept."divisionId", div."id"),
    "campusId" = COALESCE(dept."campusId", c."id")
FROM "Department" dept
JOIN "AcademicDivision" div ON div."code" = 'DIPLOMA'
JOIN "Campus" c ON c."code" = 'MAIN'
WHERE co."departmentId" = dept."id"
  AND co."divisionId" IS NULL;

UPDATE "User" u
SET "divisionId" = div."id",
    "campusId" = c."id"
FROM "AcademicDivision" div
JOIN "Campus" c ON c."code" = 'MAIN'
WHERE div."code" = 'DIPLOMA'
  AND u."role" IN ('DEPT_HEAD', 'INSTRUCTOR', 'STUDENT')
  AND u."divisionId" IS NULL;

-- Create UserDivisionAssignment rows for existing non-SUPERADMIN users assigned to DIPLOMA
INSERT INTO "UserDivisionAssignment" ("id", "userId", "divisionId", "campusId", "departmentId", "isPrimary")
SELECT gen_random_uuid(), u."id", u."divisionId", u."campusId", u."departmentId", true
FROM "User" u
WHERE u."divisionId" IS NOT NULL
  AND u."role" IN ('ADMIN', 'DEPT_HEAD', 'INSTRUCTOR', 'STUDENT')
ON CONFLICT ("userId", "divisionId") DO NOTHING;
