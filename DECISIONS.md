# Architecture & Design Decisions

This file records pragmatic, safe decisions made during development of the WPC-SC Quiz Portal.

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
   - `prisma/seed.ts` seeds only reference data (9 WPC-SC departments, system settings, and the current academic term `2026-S1`). It never creates a user with a default password.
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
