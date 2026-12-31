# Architecture & Design Decisions

This file records pragmatic, safe decisions made during development of the WPTC-SC Quiz Portal.

## 2026-12-27 — Phase 1: Setup, Docker, Prisma Schema, Seed Data

1. **Brand palette derived from `/public/logo.png`:**
   - Primary interactive color: deep institutional blue (`#1b528c`) taken from the logo's horizontal rule.
   - Brand accent: college crimson (`#a61c1c`) taken from the seal ring and Amharic lettering.
   - Rationale: keeps the exam interface calm and Moodle-like while keeping error/flagged danger red semantically distinct and paired with icons and text labels.

2. **Prisma ORM version (`prisma@7.10.1`):**
   - Upgraded from Prisma 6 to Prisma 7 stable (not 8) following the official Prisma 7 upgrade guide: `"type": "module"` in `package.json`, `prisma.config.ts` holding `DATABASE_URL`, `provider = "prisma-client"` generating TypeScript client into `src/generated/prisma`, and `@prisma/adapter-pg` with `pg` passed to `PrismaClient`.

3. **Zero runtime external CDNs or fonts:**
   - Configured `next.config.ts` with `images: { unoptimized: true }` and used system font fallbacks including Ethiopic (`Noto Sans Ethiopic`, `Nyala`, `Ebrima`) for Phase 1. A self-hosted Ethiopic `.woff2` font will be bundled in Phase 8 (translation & accessibility).

4. **SUPERADMIN bootstrap:**
   - `prisma/seed.ts` seeds only reference data (9 WPTC-SC departments, system settings, and the current academic term `2026-S1`). It never creates a user with a default password.
   - The first `SUPERADMIN` is created interactively or via flags using `pnpm db:create-superadmin` (`scripts/create-superadmin.ts`), which hashes the password with Argon2id and writes an `AuditLog` entry.

5. **Background worker (`pg-boss`):**
   - `src/worker/index.ts` uses `pg-boss` v12 (`DATABASE_URL`, no Redis needed) to schedule and execute the `auto-submit-expired-attempts` job on a cron schedule in `Africa/Addis_Ababa`, delegating to the idempotent, testable `processExpiredAttempts` function in `src/worker/jobs.ts`.

6. **Node.js 24 LTS runtime:**
   - `Dockerfile` base image uses `node:24-alpine` and `package.json` `"engines"` requires `>=24.0.0`.

7. **Soft delete & immutability:**
   - Core academic, question, quiz, and user entities include `archivedAt` timestamps for soft deletion so historical results and attempts remain intact.
   - `AttemptQuestion` stores a JSON snapshot of each question version and its option order so editing a question never alters past attempts.

8. **Local build verification note:**
   - `pnpm exec next build --webpack` is verified clean on this Windows Node 24.19.0 environment (Turbopack's PostCSS child-process loopback socket `127.0.0.1` is blocked locally). Docker builds use Node 24 with the standard Turbopack `pnpm build`.

## 2026-12-27 — Phase 6 Load Test Verification (500 Students)

- **Scenario:** `per-vu-iterations`, 500 distinct student accounts (`LOAD_STU_0001`..`LOAD_STU_0500`), 1 iteration each, spread over 2 minutes with thinking time against `wpcsc_quiz_test` (with access code, answer-leakage checks, 3 saves per student, and submit).
- **Results:**
  - `checks_succeeded`: `100.00%` (`4,500 / 4,500`)
  - `http_req_failed`: `0.00%` (`0 / 3,500`)
  - `save_answer_duration_ms` p(95): **`117.31 ms`** (avg `61.84 ms`, max `250.79 ms`, target `<500 ms`) — improved from `6.38 s`
  - `login_duration_ms` p(95): **`314.37 ms`** (OWASP Argon2id `m=19 MiB, t=2, p=1` with concurrency semaphore)
  - `start_attempt_duration_ms` p(95): **`181.97 ms`**
  - `submit_duration_ms` p(95): **`204.28 ms`**
  - Database verification: `500` submitted attempts, `500` unique students, `0` duplicates, `1,500` saved answers.


## Dual Academic Divisions (Diploma & Degree) — 2026-12-29

- **Structure:** Added `AcademicDivision` (`DIPLOMA`, `DEGREE`), `Campus` (`MAIN`, `SATELLITE`), and `UserDivisionAssignment` (allowing one `User` account to hold responsibilities in one or both divisions without duplicate accounts).
- **Backward-compatible migration:** `prisma/migrations/20261229152500_dual_academic_divisions/migration.sql` adds nullable foreign keys (`divisionId`, `campusId`, `programId`, `levelId`, `username`, `hasGlobalAccess`) and idempotently backfills existing records to `DIPLOMA` / `MAIN` campus **only**. Existing Diploma data is preserved and no existing user or department is assigned to `DEGREE` automatically.
- **Independent Degree departments:** The 9 seeded TVET departments belong strictly to `DIPLOMA` / `MAIN`. Degree (Satellite Campus) departments are configured independently by `SUPERADMIN`.
- **Fail-closed RBAC:** `SUPERADMIN` and explicitly flagged `hasGlobalAccess` `ADMIN` accounts access both divisions. Scoped `ADMIN` accounts access only assigned divisions (and fail closed if unassigned). `DEPT_HEAD` accounts are restricted to both their assigned department and division when approving or rejecting quizzes.

## 2026-12-30 — Guided Setup, Security, Preferences & Terminology Updates

- **Terminology:** Renamed user-facing **Divisions → Programs** (institutional `Diploma` / `Degree` grouping), academic **Programs → Study Programs**, and Academic Management Step 1 → **Academic Levels** — keeping all Prisma models, IDs, foreign keys, and `/api/v1/divisions` / `/api/v1/programs` endpoints unchanged.
- **Per-Quiz Settings & User Preferences via `Setting` table:** Stored `quiz_review:{quizId}` (`showAnswers`), `quiz_session_lock:{quizId}` (`lockSingleSession`), and `user_prefs:{userId}` (`preferredLocale`, `theme`, `sidebarOpen`, `density`, `lastVisitedPath`) in the existing key-value `Setting` table with zero schema migrations.
- **Timezone & Contact:** Standardized default timezone to `Africa/Nairobi` (EAT, UTC+3) and removed phone number `0113301693`, keeping `info@wptc.edu.et`.
- **Password Policy & Reset:** Aligned UI hints and endpoints to `MIN_PASSWORD_LENGTH = 4` (Argon2id hashed). Simplified the Superadmin custom **Reset Password** modal to a single password input + optional `mustChangePassword` checkbox, soft-revoking active sessions (`revokedAt: new Date()`).
- **Multi-Department Head Access:** Standardized `/head/approvals`, `/head/reports`, `/teach/quizzes/[id]/results`, `/api/v1/reports/quizzes/[id]/export`, and `/admin/users` (scoped to `STUDENT`/`INSTRUCTOR`) on `getDeptHeadDepartmentIds(session.user)`.
- **Exam Engine Hardening:** Fixed `nextAttemptNumber` calculation (`max + 1` instead of `count + 1`) after instructor attempt removal, added client + server active-exam navigation guards (`redirectIfActiveExam`), added automatic submission at `00:00` (`AUTO_SUBMITTED`), and replaced the inline submit confirmation with a centered focus-mode modal.
- **Offline Login Page Branding:** Bundled the uploaded campus gate image locally at `public/images/campus-gate.jpg` as a full-viewport background with a centered login card and a login-page-only floating **Student Information (`?`)** modal (static credits only).

- **Lease-Based Exam Recovery & Concurrent Lock:** Used `Attempt.activeSessionToken` (`lease:{authSessionId}`) and `Attempt.lastActivityAt` with a 90-second lease window and 25-second heartbeat (`POST /api/v1/attempts/[id]/heartbeat`). Atomic conditional `updateMany` ensures a live session blocks concurrent devices (`EXAM_CONCURRENT_ACCESS_BLOCKED`) while an expired lease after a power outage or server restart safely recovers the exact same attempt (`EXAM_RECOVERED_AFTER_LEASE_EXPIRED`) without resetting `deadlineAt`.
- **CSV User Import Restore & Password Default:** Extended `/api/v1/users/import` to accept both legacy camelCase and human-readable table headers, auto-match `username` and `studentId`/`employeeId`, restore `ARCHIVED` accounts in place on re-import (avoiding unique-key conflicts), and default newly imported `STUDENT` temporary passwords to `1234` (`mustChangePassword: true` remains enabled).
- **WPTC-SC Branding & Local Favicon/PWA Icons:** Updated all user-facing branding from `WPC-SC` to `WPTC-SC` while preserving internal database/cookie/env/package identifiers. Generated local crest-based icon assets from `public/logo.png` (without modifying the original) and configured Next.js 16 `metadata.icons` and `src/app/manifest.ts`.
