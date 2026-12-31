# WPTC-SC Quiz Portal

Production-ready, LAN-first online exam and assessment system for **Wolkite Polytechnic College and Satellite Campus (WPTC-SC)**, Wolkite, Gurage Zone, Central Ethiopia Region.

- **Website:** https://ict.wptc.edu.et/
- **Contact:** info@wptc.edu.et
- **Default Timezone:** `Africa/Nairobi` (EAT, UTC+3)

## Key Capabilities

- **Roles & Strict Server-Side Access Control:** `SUPERADMIN`, `ADMIN`, `DEPT_HEAD`, `INSTRUCTOR`, `STUDENT`
  - **Dual Programs (Diploma & Degree):** Scoped data isolation between Main Campus (Diploma) and Satellite Campus (Degree). Global access is restricted to `SUPERADMIN` and explicitly flagged Global `ADMIN` accounts.
  - **Department Head Management:** Multi-department support across Dashboard, Quiz Approvals (with Recent Approvals history), Reports & Exports, Question Bank, and scoped User Management (`STUDENT` and `INSTRUCTOR` accounts only).
- **Authentication, Security & Shared-Lab Safety:**
  - Argon2id (`m=19 MiB, t=2, p=1`), database-backed HttpOnly cookies, same-origin CSRF checks, failed-only shared-IP rate limiting (500+ students behind one lab NAT IP), account lockout & unlock.
  - Login by **username, student ID, staff ID, or email** (email optional). Minimum password length: **4 characters**.
  - **Superadmin Reset Password popup:** Single custom password input with show/hide toggle, optional **Require password change at next login** checkbox, session revocation, and audit logging.
  - **Persistent User Preferences & Page Restoration:** Per-user database-backed theme, sidebar state, language, density, and last authorized visited page across all 5 roles (`GET/PATCH /api/v1/preferences`). Forced password changes and active student exams always take priority.
- **Login Page:** Full-viewport local campus gate photo (`/images/campus-gate.jpg`) with dark-blue academic overlay, centered login card, and a floating bottom-right **Student Information (`?`)** modal (static presentation data only).
- **Unified Academic Management (`/admin/academic`):**
  - **Program-Based Guided Setup:** Select an active program (or click **`+ New Program`** to start from **`0 of 5 Complete`**) and follow the animated 5-step progress workflow:
    1. **Academic Levels** (Departments)
    2. **Study Programs**
    3. **Courses**
    4. **Terms** (with clickable calendar date pickers)
    5. **Sections & Roster** (single & bulk enrollment, instructor assignments)
  - Full **Modify (Edit)** modals and archive/delete actions across all five steps.
- **User Management (`/admin/users`) & CSV Import (`/admin/users/import`):**
  - Modal **Create user** popup with required `*` indicators, right-side **Edit user** drawer, KPI summary cards, 2-row filter grid, sticky Actions `⋯` menu, and drag-and-drop **CSV Import** with 3-step validation preview.
- **Question Bank (`/teach/questions`):**
  - Course-first card view with **Instructor filter**, question/quiz counts, all 9 question types, image preview/replace/remove, visual Matching pair builder, search/type filter, `Modify/Copy/Delete` menu, and **multi-select bulk delete**.
- **Quiz Builder, Workflow & Live Monitor:**
  - Grouped **Create quiz** cards with calendar pickers, exam password (access code) management, and randomization options.
  - **Edit quiz** supports **Duration**, **Attempts allowed**, **Opening/Closing time**, **Exam password**, and **Lock attempt to one session / device** (hides non-editable fields when locked).
  - Workflow: `DRAFT → SUBMITTED → APPROVED → PUBLISHED → CLOSED` (plus `REJECTED` with comment and **Reopen quiz** from `CLOSED`).
  - **Live Monitor:** Real-time SSE with status filter pills, single & bulk selection across **all** rows (including submitted), `+5m/+10m/+15m/custom`, `Unlock`, `Grant +1/+2 attempts`, `Reset to base`, `Force submit`, and **`Remove attempt`** (single/bulk).
- **Resilient Exam Engine & Grading:**
  - Active exam **navigation lock** (blocks Back button, intercepts internal links, `beforeunload` warning, server-side redirect guard for active `IN_PROGRESS` attempts).
  - Server-owned deadline with monotonic timer, IndexedDB offline answer queue, **automatic submission at `00:00`** (`AUTO_SUBMITTED`), centered **focus-mode submit confirmation modal**, and themed completion card.
  - **Grading & Results:** Auto-grading for objective types, blind manual grading queue, instructor toggle **Allow students to view exam with answers** (gated `/student/results/[id]` review page), and CSV/Excel exports.
- **Notifications & System Health:**
  - Real notifications dispatched on quiz submit (`DEPT_HEAD`), approve/reject (`INSTRUCTOR`), publish & result release (`STUDENT`), with clickable links and live bell badge refresh.
  - **System Health Monitoring** at `/super/health` & `/api/v1/super/health` with error boundaries (`error.tsx`, `global-error.tsx`).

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
pnpm db:create-superadmin   # interactive; email optional, min 4-char password

pnpm dev                   # web app (http://localhost:3000)
pnpm worker                # pg-boss background auto-submit worker
```

## Testing & Verification Commands

```bash
pnpm typecheck             # TypeScript strict check
pnpm lint                  # Biome format & lint check
pnpm test                  # Vitest unit + integration tests
pnpm test:e2e              # Playwright E2E browser tests
pnpm exec next build --webpack   # Production build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for LAN/Docker/HTTP/HTTPS/backup operations, [docs/UBUNTU_26_04_DOCKER_LAN.md](docs/UBUNTU_26_04_DOCKER_LAN.md) for the step-by-step Ubuntu 26.04 LTS Docker guide, [docs/USER_GUIDE.md](docs/USER_GUIDE.md) for role-based guides, and [DECISIONS.md](docs/DECISIONS.md) for architecture notes.


## Recent Enhancements (2026-12-31)

- **Branding:** Renamed user-facing branding across the portal, exports, docs, and presentation to **WPTC-SC Quiz Portal** (internal DB/cookie/package identifiers preserved).
- **Website Icons & PWA Manifest:** Added crest-based local icons in `public/` (`favicon.ico`, `favicon.svg`, `icon.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`), wired into `src/app/layout.tsx` metadata and `src/app/manifest.ts` (original `public/logo.png` untouched).
- **Exam Recovery & Concurrent Session Lock:** Implemented atomic lease-based session locking (`src/lib/exam-session-lock.ts`, 90s lease, 25s heartbeat at `POST /api/v1/attempts/[id]/heartbeat`) to recover unfinished exams after power failures/restarts without resetting deadlines while blocking concurrent logins on other devices with **Examination Already Active**.
- **User Management & CSV Import:** Added single/bulk checkbox selection (**Activate**, **Deactivate**, **Drop**). Extended CSV import (`src/app/api/v1/users/import/route.ts`) to support `User,Username,ID / Email,Role,Program,Campus,Department,Study Program,Status`, keep `Username` and `ID` identical, restore `ARCHIVED` users on re-import, and assign default temporary password `1234` for newly imported `STUDENT` accounts.
- **UI Upgrades:** Refreshed Administration dashboard, Superadmin System Settings & System Health dashboards, Profile (all roles), Notifications (filter tabs & type icons), Student & Staff Results pages, Department Head Academic Management, Create Section, Enrollments & Instructors panel (high-contrast buttons), header account dropdown menu, and Study Program code chips in Create Course.
- **Project Assets:** `WPTC-SC_Quiz_Portal_Project_Presentation_Final.pptx` (18 slides), `students-import.csv` (13 students, `DEG-ICT`), and `os-quiz-20-questions.csv` (20 Operating Systems questions across all 9 types).
