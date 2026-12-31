# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are students and staff at Wolkite Polytechnic College and Satellite Campus (WPTC-SC) across 9 departments (ICT, Electro Technology, Pre-construction, Construction, Hotel & Tourism, Textile, Garment, Metal Manufacturing, Automotive):

- **Students** taking timed quizzes and checking results on shared computer labs and phones.
- **Instructors** building question banks, authoring quizzes, monitoring live exams, and grading.
- **Department Heads** reviewing and approving quizzes and inspecting department reports.
- **Admins** managing users, departments, programs, courses, sections, and terms, and issuing one-time password reset codes.
- **Superadmins** controlling system settings (including self-registration switch), admin accounts, audit logs, and backups.

## Product Purpose

A calm, clear, fast, Moodle-style college exam system running reliably on a college LAN that may have no internet access, unstable power, and shared lab computers.

## Positioning

Built specifically for WPTC-SC's 9 departments, Ethiopian/Gregorian calendar and Amharic/English requirements, shared-lab safety (one active session per attempt, account-focused rate limiting rather than blocking shared lab IPs, clearing client drafts on logout), and zero external runtime CDN or font dependencies.

## Operating Context

- Shared computer labs (multiple users behind one IP) and mobile phones (360px+).
- Unstable power and LAN connectivity; no internet at runtime.
- Local time zone: `Africa/Nairobi` (EAT, UTC+3).
- Self-hosted assets only (college logo in `/public/logo.png`, login campus photo in `/public/images/campus-gate.jpg`).

## Capabilities and Constraints

- Full-stack TypeScript (strict), Next.js 16 (App Router), React 19, Tailwind CSS v4, PostgreSQL + Prisma 7, Argon2id, database-backed HttpOnly sessions, `pg-boss` worker.
- Role **and** ownership checks enforced server-side for every page, action, and API route.
- No fake data, placeholders, or external CDNs/fonts at runtime.
- Phase 2 scope: login by student ID or email, logout, forced password change, admin-issued one-time code password reset (no email needed), CSRF protection, lab-safe rate limiting, server-side role checks for all 5 roles, registration switch (off by default), Moodle-style responsive app shell and role dashboards, and audit logging.

## Brand Commitments

- **Name:** WPTC-SC Quiz Portal — Wolkite Polytechnic College and Satellite Campus (ወልቂጤ ፖሊ-ቴክኒክ ኮሌጅ).
- **Website & contact:** https://ict.wptc.edu.et/ · info@wptc.edu.et.
- **Asset:** `/public/logo.png`. No Moodle logo or Moodle assets.
- **Palette:** Derived from `/public/logo.png` — primary deep blue (`#1b528c`), accent crimson (`#a61c1c`), neutral light gray canvas (`#f3f5f8`), crisp white cards, thin borders, 8px corners.
- **Mode:** Calm, clear, fast, Moodle-style (`Operate` mode — scannability, restraint, familiar patterns). No decorative animation on the exam screen.

## Evidence on Hand

- Official college logo at `public/logo.png`.
- 9 seeded WPTC-SC departments and current term `2026-S1` in PostgreSQL (`wpcsc_quiz`).
- No fabricated metrics, fake courses, or fake student activity shown on dashboards; empty states reflect real database counts (`0`).

## Product Principles

1. **Exam rules and security first:** server-side role checks, audit logging, CSRF, and safe shared-lab defaults outrank decoration.
2. **Familiar Moodle clarity:** calm layout, clear navigation, breadcrumbs, and plain language over trendy chrome.
3. **Zero fake data:** dashboards display live database counts and honest empty states.
4. **LAN-first speed and reliability:** server-rendered by default, no external requests at runtime, works from 360px phones to desktop labs.

## Accessibility & Inclusion

- Target: WCAG 2.1 AA (keyboard navigation, visible focus rings, >=4.5:1 body contrast, status always paired with icons and text — never color alone).
- Bilingual English and Amharic Unicode support (full translation files and self-hosted Ethiopic font arrive in Phase 8).
