<div align="center">
  <img src="public/logo.png" alt="Wolkite Polytechnic College Logo" width="96" />
  <h1>WPTC-SC Quiz Portal</h1>
  <p><strong>Production-ready, LAN-first online exam and assessment system for Wolkite Polytechnic College and Satellite Campus (WPTC-SC)</strong></p>
  <p>Wolkite, Gurage Zone, Central Ethiopia Region &middot; EAT (UTC+3)</p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react" alt="React 19" />
    <img src="https://img.shields.io/badge/Prisma-7-2D3748?style=flat-square&logo=prisma" alt="Prisma 7" />
    <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 17" />
    <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
    <img src="https://img.shields.io/badge/HTTPS-Cloudflare%20Tunnel-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Cloudflare Tunnel" />
  </p>

  <p>
    <a href="#live-access">Live Access</a> &middot;
    <a href="#documentation">Documentation</a> &middot;
    <a href="#key-capabilities">Features</a> &middot;
    <a href="#architecture">Architecture</a> &middot;
    <a href="#quick-start-docker">Quick Start</a> &middot;
    <a href="#local-development">Local Dev</a> &middot;
    <a href="#verified-500-student-load-test">Load Test</a> &middot;
    <a href="#project-assets">Assets</a>
  </p>
</div>

---

## Live Access

| Environment | URL | Notes |
|---|---|---|
| **Public HTTPS (Tailscale Funnel — Permanent)** | [https://wpc-quiz-portal.taile04526.ts.net](https://wpc-quiz-portal.taile04526.ts.net) | Free fixed HTTPS URL (persists across restarts) |
| **Public Login** | [https://wpc-quiz-portal.taile04526.ts.net/login](https://wpc-quiz-portal.taile04526.ts.net/login) | `Secure` `HttpOnly` cookies via preserved `X-Forwarded-Proto` |
| **Local LAN** | `http://10.197.3.32` | Internal campus network access (unchanged) |
| **College Website** | [https://ict.wptc.edu.et/](https://ict.wptc.edu.et/) | Official WPTC ICT portal |
| **Contact** | [info@wptc.edu.et](mailto:info@wptc.edu.et) | Default timezone: `Africa/Nairobi` (EAT, UTC+3) |

> See [docs/TAILSCALE_FUNNEL.md](docs/TAILSCALE_FUNNEL.md) to manage your permanent public HTTPS URL, stop/start public access, or troubleshoot Funnel. For a temporary quick-tunnel alternative, see [docs/CLOUDFLARE_TUNNEL.md](docs/CLOUDFLARE_TUNNEL.md).

---

## Documentation

| Guide | Description |
|---|---|
| [docs/TAILSCALE_FUNNEL.md](docs/TAILSCALE_FUNNEL.md) | **Permanent Public HTTPS via Tailscale Funnel** — Free fixed `*.ts.net` URL, Docker setup, Let's Encrypt TLS, commands, and troubleshooting |
| [docs/CLOUDFLARE_TUNNEL.md](docs/CLOUDFLARE_TUNNEL.md) | **Public HTTPS via Cloudflare Tunnel** — Quick tunnel setup, nginx `X-Forwarded-Proto`, CSRF verification, named-tunnel upgrade, and troubleshooting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | **Deployment & LAN Operations** — Docker Compose, HTTP/HTTPS modes, database initialization, backups, and security hygiene |
| [docs/UBUNTU_26_04_DOCKER_LAN.md](docs/UBUNTU_26_04_DOCKER_LAN.md) | **Ubuntu 26.04 LTS Docker Guide** — Step-by-step installation, firewall, TLS certificates, and LAN troubleshooting |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | **Role-Based User Guide** — Workflows for Superadmin, Admin, Department Head, Instructor, and Student |
| [PRODUCT.md](PRODUCT.md) | Product requirements, goals, and functional scope |
| [DECISIONS.md](DECISIONS.md) | Architecture Decision Records (ADRs) and technical rationale |
| [AGENTS.md](AGENTS.md) | Contributor and AI-agent repository conventions |

### Important Configuration & Source Links

- **Containers & Proxy:** [docker-compose.yml](docker-compose.yml) &middot; [Dockerfile](Dockerfile) &middot; [docker/nginx/default.conf](docker/nginx/default.conf) &middot; [.env.example](.env.example)
- **Database & Scripts:** [prisma/schema.prisma](prisma/schema.prisma) &middot; [scripts/create-superadmin.ts](scripts/create-superadmin.ts) &middot; [scripts/backup.sh](scripts/backup.sh) &middot; [scripts/restore.sh](scripts/restore.sh)
- **Auth & Exam Engine:** [src/lib/auth/session.ts](src/lib/auth/session.ts) &middot; [src/lib/auth/csrf.ts](src/lib/auth/csrf.ts) &middot; [src/lib/exam-session-lock.ts](src/lib/exam-session-lock.ts) &middot; [src/lib/i18n/exam-messages.ts](src/lib/i18n/exam-messages.ts)
- **UI & Assets:** [src/components/student/exam-runner.tsx](src/components/student/exam-runner.tsx) &middot; [src/components/student/wptc-ai-companion.tsx](src/components/student/wptc-ai-companion.tsx) &middot; [src/app/manifest.ts](src/app/manifest.ts)

---

## Key Capabilities

### Identity, Roles & Campus Isolation
- **5 RBAC Roles with Strict Server-Side Enforcement:** `SUPERADMIN`, `ADMIN`, `DEPT_HEAD`, `INSTRUCTOR`, `STUDENT`.
- **Main Campus & Satellite Campus Support:** Independently configurable campuses supporting **Degree** (Academic Year I–V, Semesters) and **TVET** (Level I–V, Terms), with optional TVET enablement at Satellite Campus.
- **Department Head Scoping:** Multi-department management across Dashboard, Quiz Approvals (with history), Reports & Exports, Question Bank, and scoped User Management (`STUDENT` and `INSTRUCTOR` accounts only).
- **Access & Registration Controls (`/super/settings`):** Toggle Student Self-Registration (default: Disabled) and choose exactly which active academic programs appear on the public registration form.

### Authentication & Shared-Lab Security
- **Argon2id Hashing** (`m=19 MiB, t=2, p=1`), database-backed `HttpOnly` cookies, same-origin CSRF checks, failed-only shared-IP rate limiting (500+ students behind one lab NAT IP), and account lockout/unlock.
- **Flexible Login:** Sign in by **username, student ID, staff ID, or email** (email optional; min 4-char password).
- **Session Recovery & Revocation UX:** Friendly **Your Session Has Ended** card for expired/revoked sessions, **You have successfully signed out.** banner on logout, safe redirect preservation, and configurable idle timeout.
- **Persistent User Preferences:** Database-backed theme, sidebar state, language, density, and last visited authorized page (`GET/PATCH /api/v1/preferences`).
- **Instructor Gender Profile (`/profile`, `/admin/users`):** Optional `MALE` / `FEMALE` profile setting that dynamically names the exam companion on quizzes owned by that instructor (`MALE` → **ፈታኝ**, `FEMALE` → **ፈቷኛ**, Unspecified → **WPTC AI**). Raw gender is never exposed to students.

### Academic, User & Question Management
- **Unified Academic Management (`/admin/academic`):** Guided 5-step setup (**Departments → Study Programs → Courses → Terms → Sections & Roster**) with full Edit/Archive workflows and dependent campus/structure dropdowns.
- **User Management (`/admin/users`) & CSV Import (`/admin/users/import`):** Modal creation, right-side **Edit user** drawer, KPI cards, multi-filter grid, single/bulk actions (**Activate**, **Deactivate**, **Drop**), and 3-step drag-and-drop CSV import (auto-restores archived users).
- **Question Bank (`/teach/questions`):** Course-first card view across all **9 question types** (Single Choice, Multiple Select, True/False, Matching, Ordering, Fill in the Blank, Numeric, Short Answer, Essay), image preview/replace/remove, search/type filter, and multi-select bulk delete.

### Quiz Workflow, Live Monitor & Resilient Exam Engine
- **Manage Quiz & Instructor-Controlled Settings (`/teach/quizzes/[id]/edit`):** Direct edits without re-approval for **Duration** (`+5m/+10m/+15m`), **Attempts allowed** (`+1/+2`), **Opening/Closing time**, **Exam password**, **Block Concurrent Sessions** (`ON/OFF`), and **Questions per page** (`1–10`), with full audit diffs and unchanged publication status.
- **Approval Workflow:** `DRAFT → SUBMITTED → APPROVED → PUBLISHED → CLOSED` (plus `REJECTED` with comment and **Reopen quiz** from `CLOSED`).
- **Live Monitor (SSE):** Real-time status pills, tab-switch counts, last activity timestamps, activity log modal, time extensions, attempt unlocking/grants, force submit, and single/bulk attempt removal.
- **Modernized Exam UI & Compact WPTC AI Companion:** Clean 3-column desktop / mobile-drawer layout, clickable answer cards, per-question debounced autosave with IndexedDB offline fallback, server-authoritative countdown timer, tab-switch recording, and a permanently minimized floating robot companion with safe-area shifting, cursor-follow eyes, expressions, and Finish Attempt? integration.
- **Power-Failure & Restart Recovery:** Atomic lease-based session locking (90s lease, 25s heartbeat) restores unfinished attempts with saved answers and original server deadline when students manually select their course and click **Resume Quiz**.

### Grading, Notifications & Health
- **Auto-Grading & Blind Manual Grading:** Objective auto-grading, blind essay/short-answer queue, instructor toggle **Allow students to view exam with answers**, and CSV/Excel exports.
- **Notifications & System Health:** Live bell badge notifications for quiz lifecycle events, plus `/super/health` monitoring and error boundaries.

---

## Architecture

```text
Internet User (HTTPS)                        Campus LAN User (HTTP)
        │                                              │
        ▼                                              │
Cloudflare Edge (automatic TLS)                        │
        │  QUIC / HTTP2 outbound tunnel                │
        ▼                                              ▼
wpcsc-cloudflared ──► nginx (port 80, preserves X-Forwarded-Proto)
                           │
                           ▼
                    app (Next.js 16) ──► postgres (PostgreSQL 17)
                                                ▲
                    worker (pg-boss) ───────────┘
                    backup (nightly cron) ──────┘
```

All 5 core services (`app`, `worker`, `postgres`, `nginx`, `backup`) run via [docker-compose.yml](docker-compose.yml) on an isolated internal Docker bridge network (`wpc-sc-quiz-portal_internal`).

---

## Quick Start (Docker)

```bash
# 1. Configure environment secrets
cp .env.example .env
# Edit .env — generate hex secrets (avoid base64 '/' or '+' in DATABASE_URL):
#   openssl rand -hex 24   # POSTGRES_PASSWORD
#   openssl rand -hex 32   # SESSION_SECRET
chmod 600 .env
chmod +x scripts/backup.sh

# 2. Build and start all services
docker compose up -d --build
docker compose ps

# 3. Run migrations and bootstrap first SUPERADMIN (via worker container)
docker compose exec -T worker pnpm exec prisma migrate deploy
docker compose exec -T worker pnpm db:seed
docker compose exec worker pnpm db:create-superadmin

# 4. Verify health
curl -sS http://127.0.0.1/api/v1/health
```

> **Note:** Always run Prisma CLI commands inside the `worker` container (not `app`), because `app` uses the minimal Next.js standalone runner image.

### Optional: Expose Publicly over HTTPS (Cloudflare Tunnel)

```bash
docker run -d \
  --name wpcsc-cloudflared \
  --network wpc-sc-quiz-portal_internal \
  --restart unless-stopped \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate --url http://nginx:80

docker logs wpcsc-cloudflared 2>&1 | grep trycloudflare.com
```

Full setup, commands, and custom-domain instructions: [docs/CLOUDFLARE_TUNNEL.md](docs/CLOUDFLARE_TUNNEL.md).

---

## Local Development

```bash
cp .env.example .env
# Edit .env with your local PostgreSQL DATABASE_URL and strong secrets

pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm db:create-superadmin   # interactive; email optional, min 4-char password

pnpm dev                   # web app (http://localhost:3000)
pnpm worker                # pg-boss background auto-submit worker
```

---

## Testing & Verification

```bash
pnpm typecheck                     # TypeScript strict check
pnpm lint                          # Biome format & lint check
pnpm test                          # Vitest unit + integration tests
pnpm test:e2e                      # Playwright E2E browser tests
pnpm exec prisma validate          # Prisma schema validation
pnpm exec next build --webpack     # Production build
```

Latest unit check status: `13` test files, `83/83` tests passing (`vitest run tests/unit/ tests/phase1.test.ts`), Biome `0` errors, TypeScript `0` errors.

---

## Verified 500-Student Load Test (`k6`, `wpcsc_quiz_test`)

- **Scenario:** `per-vu-iterations`, 500 distinct student accounts, 1 iteration each, spread over 2 minutes with thinking time (login + access code + answer-leakage check + 3 saves + submit).

| Metric | Result | Target |
|---|---|---|
| Checks succeeded | `100.00%` (`4,500 / 4,500`) | `100%` |
| HTTP failed | `0.00%` (`0 / 3,500`) | `0%` |
| `save_answer` p(95) | `117.31 ms` (avg `61.84 ms`, max `250.79 ms`) | `< 500 ms` |
| `login` p(95) | `314.37 ms` | — |
| `start_attempt` p(95) | `181.97 ms` | — |
| `submit` p(95) | `204.28 ms` | — |
| DB integrity | `500` attempts, `500` unique students, `0` duplicates, `1,500` saved answers | Exact |

---

## Project Assets

| File | Description |
|---|---|
| [WPTC-SC_Quiz_Portal_Project_Presentation_Final.pptx](WPTC-SC_Quiz_Portal_Project_Presentation_Final.pptx) | Final 18-slide project presentation |
| [students-import.csv](students-import.csv) | Sample student CSV import file (`DEG-ICT`, 13 students) |
| [quiz-questions.csv](quiz-questions.csv) | Sample question bank CSV across all 9 question types |
| [public/logo.png](public/logo.png) | Official Wolkite Polytechnic College logo (plus favicon/PWA icons in [public/](public/)) |

---

<div align="center">
  <p>Maintained by <a href="https://github.com/milesdevx">milesdevx</a> &middot; <a href="https://github.com/milesdevx/WPC-SC-Quiz-Portal">GitHub Repository</a></p>
</div>
