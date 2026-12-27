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
