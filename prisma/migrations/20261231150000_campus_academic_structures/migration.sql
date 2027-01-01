-- Independent Campus & Academic Structure (Degree / TVET) Configuration
-- Safe, additive migration: preserves all existing IDs, users, quizzes, attempts, grades, and audit logs.

-- 1. Create CampusAcademicDivision join table (decouples Campus from 1:1 division mapping)
CREATE TABLE IF NOT EXISTS "CampusAcademicDivision" (
    "id" UUID NOT NULL,
    "campusId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampusAcademicDivision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CampusAcademicDivision_campusId_divisionId_key"
    ON "CampusAcademicDivision"("campusId", "divisionId");
CREATE INDEX IF NOT EXISTS "CampusAcademicDivision_campusId_idx"
    ON "CampusAcademicDivision"("campusId");
CREATE INDEX IF NOT EXISTS "CampusAcademicDivision_divisionId_idx"
    ON "CampusAcademicDivision"("divisionId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CampusAcademicDivision_campusId_fkey') THEN
        ALTER TABLE "CampusAcademicDivision"
            ADD CONSTRAINT "CampusAcademicDivision_campusId_fkey"
            FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CampusAcademicDivision_divisionId_fkey') THEN
        ALTER TABLE "CampusAcademicDivision"
            ADD CONSTRAINT "CampusAcademicDivision_divisionId_fkey"
            FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- 2. Add campusId to Program
ALTER TABLE "Program"
    ADD COLUMN IF NOT EXISTS "campusId" UUID;

CREATE INDEX IF NOT EXISTS "Program_campusId_idx" ON "Program"("campusId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Program_campusId_fkey') THEN
        ALTER TABLE "Program"
            ADD CONSTRAINT "Program_campusId_fkey"
            FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 3. Add progression kind to Level ('ACADEMIC_YEAR' for Degree, 'TVET_LEVEL' for TVET)
ALTER TABLE "Level"
    ADD COLUMN IF NOT EXISTS "kind" VARCHAR(24) NOT NULL DEFAULT 'TVET_LEVEL';

CREATE INDEX IF NOT EXISTS "Level_kind_idx" ON "Level"("kind");

-- 4. Add optional campus/structure and academic progression metadata to Term
ALTER TABLE "Term"
    ADD COLUMN IF NOT EXISTS "campusId" UUID,
    ADD COLUMN IF NOT EXISTS "divisionId" UUID,
    ADD COLUMN IF NOT EXISTS "academicYear" VARCHAR(32),
    ADD COLUMN IF NOT EXISTS "semesterNumber" INTEGER;

CREATE INDEX IF NOT EXISTS "Term_campusId_idx" ON "Term"("campusId");
CREATE INDEX IF NOT EXISTS "Term_divisionId_idx" ON "Term"("divisionId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Term_campusId_fkey') THEN
        ALTER TABLE "Term"
            ADD CONSTRAINT "Term_campusId_fkey"
            FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Term_divisionId_fkey') THEN
        ALTER TABLE "Term"
            ADD CONSTRAINT "Term_divisionId_fkey"
            FOREIGN KEY ("divisionId") REFERENCES "AcademicDivision"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. Update AcademicDivision display labels to Degree & TVET (preserving internal codes DIPLOMA / DEGREE)
UPDATE "AcademicDivision"
SET "shortName" = 'TVET',
    "name" = 'TVET Programs',
    "nameAm" = NULL,
    "description" = 'TVET occupational programs with Level I-V progression.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'DIPLOMA';

UPDATE "AcademicDivision"
SET "shortName" = 'Degree',
    "name" = 'Degree Programs',
    "nameAm" = NULL,
    "description" = 'Undergraduate Degree programs with Academic Year I-V progression.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'DEGREE';

-- 6. Backfill campus-to-academic-structure offerings
-- Main Campus: TVET enabled by default; Degree disabled by default (toggleable).
-- Satellite Campus: Degree enabled by default; TVET disabled by default (toggleable).
INSERT INTO "CampusAcademicDivision" ("id", "campusId", "divisionId", "isEnabled", "createdAt", "updatedAt")
SELECT gen_random_uuid(), c."id", d."id",
       CASE
         WHEN c."code" = 'MAIN' AND d."code" = 'DIPLOMA' THEN true
         WHEN c."code" = 'SATELLITE' AND d."code" = 'DEGREE' THEN true
         ELSE false
       END,
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
FROM "Campus" c
CROSS JOIN "AcademicDivision" d
WHERE c."code" IN ('MAIN', 'SATELLITE')
  AND d."code" IN ('DIPLOMA', 'DEGREE')
ON CONFLICT ("campusId", "divisionId") DO NOTHING;

-- 7. Backfill Program.campusId from each program's Department.campusId
UPDATE "Program" p
SET "campusId" = d."campusId",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Department" d
WHERE p."departmentId" = d."id"
  AND p."campusId" IS NULL
  AND d."campusId" IS NOT NULL;

-- 8. Backfill Level.kind = 'ACADEMIC_YEAR' for Degree programs
UPDATE "Level" l
SET "kind" = 'ACADEMIC_YEAR',
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Program" p
JOIN "AcademicDivision" d ON d."id" = p."divisionId"
WHERE l."programId" = p."id"
  AND d."code" = 'DEGREE'
  AND l."kind" <> 'ACADEMIC_YEAR';
