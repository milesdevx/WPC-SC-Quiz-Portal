# WPC-SC Quiz Portal

Production-ready, LAN-first online exam and assessment system for **Wolkite Polytechnic College and Satellite Campus (WPC-SC)**, Wolkite, Gurage Zone, Central Ethiopia Region.

- **Website:** https://ict.wptc.edu.et/
- **Contact:** 0113301693 · info@wptc.edu.et
- **Default Timezone:** `Africa/Addis_Ababa`

## Key Capabilities

- **Roles & Strict Server-Side Access Control:** `SUPERADMIN`, `ADMIN`, `DEPT_HEAD`, `INSTRUCTOR`, `STUDENT`
- **Authentication & Shared-Lab Safety:** Argon2id (`m=19 MiB, t=2, p=1`), database-backed HttpOnly cookies, same-origin CSRF checks, failed-only shared-IP rate limiting (500+ students behind one lab NAT IP), account lockout & admin unlock, one-time admin-issued password reset codes (no email required), forced password change, and registration switch off by default.
- **Academic Management:** Departments (all 9 WPC-SC departments seeded), programs, terms, courses, sections, single/bulk CSV student enrollments, instructor assignments, registration approval, and UTF-8 BOM Amharic-safe CSV user import with preview and formula-injection protection.
- **Question Bank:** All 9 question types (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `MATCHING`, `ORDERING`, `FILL_IN_BLANK`, `NUMERIC`, `SHORT_ANSWER`, `ESSAY`), immutable version history, duplicate, archive, sanitized rich text (`sanitize-html`), scoped image upload (PNG/JPEG/WebP magic-byte check), self-hosted KaTeX math, and CSV/Excel (`.xlsx`) import with preview.
- **Quiz Builder & Approval Workflow:** `DRAFT → SUBMITTED → APPROVED → PUBLISHED → CLOSED` (plus `REJECTED` with mandatory comment), locked question versions when published, shuffle options, access codes, random draw rules, and student accommodations (extra time / extra tries).
- **Resilient Exam Engine & Live Monitor:** Server-owned deadline `min(start + duration + extra, close)`, 10s grace window, monotonic server-synced timer, IndexedDB offline answer queue cleared on sync/logout, revision-guarded atomic PostgreSQL UPSERT autosave, idempotent double-submit safe finalization, single active session takeover, SSE live monitor with add time/unlock/force submit, and strict stripping of correct answers/explanations.
- **Grading, Reports & Exports:** Auto-grading for all 7 objective types (partial credit + negative marking), blind-grading manual queue for essays/short answers, released-only student results with appeals, summary statistics, and audited CSV/Excel exports.
- **Localization & Accessibility:** English & Amharic (`EN` / `አማ`) dictionary with key parity, Gregorian & Ethiopian calendar display, light/dark mode, and WCAG 2.1 AA skip link and focus rings.

## Verified 500-Student Load Test (`k6`, `wpcsc_quiz_test`)

- **Scenario:** `per-vu-iterations`, 500 distinct student accounts, 1 iteration each, spread over 2 minutes with thinking time (login + access code + answer-leakage check + 3 saves + submit).
- **Checks succeeded:** `100.00%` (`4,500 / 4,500`) · **HTTP failed:** `0.00%` (`0 / 3,500`)
- **`save_answer` p(95):** `117.31 ms` (avg `61.84 ms`, max `250.79 ms`, target `<500 ms`)
- **`login` p(95):** `314.37 ms`
- **`start_attempt` p(95):** `181.97 ms`
- **`submit` p(95):** `204.28 ms`
- **Database verification:** `500` submitted attempts, `500` unique students, `0` duplicates, `1,500` saved answers.

## Local Development

```bash
cp .env.example .env
# Edit .env with your PostgreSQL DATABASE_URL and strong secrets

pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm db:create-superadmin   # interactive; no default password is ever seeded

pnpm dev                   # web app (http://localhost:3000)
pnpm worker                # pg-boss background auto-submit worker
```

## Testing & Verification Commands

```bash
pnpm typecheck             # TypeScript strict check
pnpm lint                  # Biome format & lint check
pnpm test                  # Vitest unit + integration tests (set TEST_DATABASE_URL for DB tests)
pnpm test:e2e              # Playwright E2E browser tests
pnpm exec next build --webpack   # Production build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for LAN/Docker/HTTPS/backup operations and [docs/USER_GUIDE.md](docs/USER_GUIDE.md) for role-based guides.
