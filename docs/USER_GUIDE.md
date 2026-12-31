# WPTC-SC Quiz Portal — User Guides

## Superadmin & Admin

- **First login:** Sign in at `/login` with your **username**, **student/staff ID**, or **email** and password.
  - A floating **`?`** button in the bottom-right corner of the login page opens the **Student Information** popup (credits only; no database accounts).
- **System Administration (Superadmin only):**
  - **Settings** (`/super/settings`): Toggle student self-registration and system options.
  - **System Health** (`/super/health`): Monitor database connectivity and recent runtime errors.
  - **Audit Log** (`/super/audit`): Review security, administrative, and exam actions.
- **Users (`/admin/users`):**
  - Click **Create user** to open the creation modal (fields marked `*` are required; email is optional).
  - Use the **`⋯` Actions** menu to view details, edit, approve/reject, activate/deactivate, unlock, revoke sessions, or archive accounts.
  - **Reset Password (Superadmin):** Opens a custom popup with the user's details, a single **New Password** input (min 4 chars, show/hide toggle), and **Require password change at next login**. Active sessions are revoked automatically.
- **CSV Import (`/admin/users/import`):** Drag and drop or paste a CSV file, follow the 3-step validation preview, confirm import, and download unique temporary passwords.
- **Academic Management (`/admin/academic`):**
  - Choose an active program from **Select an Active Program** and click **Continue →**, or click **`+ New Program`** to start from **`0 of 5 Complete`**.
  - Follow the animated 5-step guided setup: **1. Academic Levels → 2. Study Programs → 3. Courses → 4. Terms → 5. Sections & Roster**.
  - Every tab supports creating, editing (pencil icon), and archiving/deleting records. Terms include clickable **Calendar** buttons next to Start/End dates.

## Department Head

- **Dashboard (`/head`):** View counts across all assigned departments (`headedDepartments` supported).
- **Academic Management (`/admin/academic`):** Manage courses, sections, and rosters within your assigned department(s).
- **Users (`/admin/users`):** Manage **`STUDENT`** and **`INSTRUCTOR`** accounts within your assigned department(s).
- **Question Bank (`/teach/questions`):** Browse course cards with **Instructor filter**, question counts, and quiz counts.
- **Quiz Approvals (`/head/approvals`):** Approve or reject pending submitted quizzes (with mandatory rejection comment) and review the **Recent approvals** history table.
- **Reports (`/head/reports`):** View KPI summaries, per-quiz results (`/teach/quizzes/[id]/results`), and export CSV/Excel reports.

## Instructor

- **Question Bank (`/teach/questions`):** Select a course card to create, modify, copy, archive, or **multi-select and bulk delete** questions across all 9 question types.
- **Create & Edit Quizzes (`/teach/quizzes/new`, `/teach/quizzes/[id]/edit`):**
  - Configure schedule (with clickable **Calendar** buttons), duration, max attempts, pass mark, optional **exam password**, and randomization options.
  - After submission/publishing, Edit quiz hides locked fields and allows updating **Duration**, **Attempts allowed**, **Opening/Closing time**, **Exam password**, and **Lock attempt to one session / device**.
  - Preview quizzes at `/teach/quizzes/[id]/preview`, **Reset extra attempts**, and **Reopen** closed quizzes.
- **Live Monitor (`/teach/quizzes/[id]/monitor`):** Real-time SSE monitor with status filter pills, single & bulk selection across **all** students (in-progress and submitted), add time, unlock session, grant `+1/+2` extra attempts, force submit, and **Remove attempt**.
- **Grading & Results (`/teach/quizzes/[id]/grading`, `/teach/quizzes/[id]/results`):**
  - Run auto-grading, grade essays/short answers (optional blind names), and release results.
  - Toggle **Allow students to view exam with answers** to control whether students see only their score or can review questions and correct answers.

## Student

- **Starting an exam (`/student/quizzes/[id]`):** View exact opening/closing times (`Africa/Nairobi`, EAT), instructor name, total questions, total marks, duration, and status (`Upcoming`, `Available`, `In progress`, `Submitted`, `Closed`). Click **Start Quiz** (enter the access code in the centered modal if required).
- **During the exam:**
  - Answers save automatically (`Saved` / `Saving` / `Offline` via IndexedDB queue).
  - Active exam **navigation lock** prevents using Back or clicking other portal links until submitted.
  - When the server-synced timer reaches **`00:00`**, the exam **auto-submits** automatically (`AUTO_SUBMITTED`).
  - Clicking **Submit all and finish** opens a centered **focus-mode confirmation modal** with answered/unanswered counts.
- **Results (`/student/results`):** View released scores. If enabled by the instructor, click **View exam & answers** (`/student/results/[id]`) to inspect responses, correct answers, explanations, and feedback.
- **Preferences:** Language, theme, sidebar state, and last visited authorized page are saved per account in the database and restored automatically on next login (except when a forced password change or active exam takes priority).
- **Shared lab computers:** Always click **Sign out** when finished.


## Updated Workflows (2026-12-31)

- **Power Failure & Exam Recovery:** If the server restarts or power drops during an exam, sign back in with your username and password. The portal restores the same unfinished attempt, saved answers, and original remaining time once the previous session lease expires (90s).
- **Single-Session Exam Protection:** Opening the same active exam on a second device or browser while the first session is active displays **Examination Already Active** and logs the blocked attempt.
- **Connection Status Indicators:** The exam header shows **Saved**, **Saving**, **Connection Lost**, or **Reconnecting**. Answers entered while offline are queued locally in IndexedDB and synced automatically on reconnect.
- **Bulk User Management:** Admins and Superadmins can select individual or all visible users in **User Management** to **Activate**, **Deactivate**, or **Drop** (archive) accounts in bulk.
- **CSV User Import:** Supports `User,Username,ID / Email,Role,Program,Campus,Department,Study Program,Status` (as well as the original 6-column template). Imported students default to temporary password `1234` and are prompted to change it at first login. Re-importing previously dropped (`ARCHIVED`) accounts restores and updates them automatically.
- **Installable App (PWA):** Use your browser's **Install** or **Add to Home Screen** option to install **WPTC-SC Quiz Portal** using the official local college crest icon.
