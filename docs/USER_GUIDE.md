# WPC-SC Quiz Portal — User Guides

## Superadmin & Admin

- **First login:** Sign in at `/login` with your email and password.
- **System settings (Superadmin):** Toggle student self-registration at `/super/settings` and review security events at `/super/audit`.
- **Users & CSV import:** Manage accounts at `/admin/users` (approve/reject pending registrations, unlock locked accounts, archive users). Bulk import via `/admin/users/import` — every imported user gets a **unique temporary password** and must change it on first login.
- **Password reset codes:** Since the college LAN has no external email, issue a 30-minute one-time reset code from `/admin`. Only a Superadmin can issue codes for or unlock Admin/Superadmin accounts.
- **Academic setup:** Manage `/admin/departments`, `/admin/programs`, `/admin/courses`, `/admin/sections` (including student enrollments and instructor assignments), and `/admin/terms`.

## Department Head

- **Dashboard & reports:** View department counts at `/head` and quiz performance across your department at `/head/reports`.
- **Quiz approvals:** Review submitted quizzes at `/head/approvals`. Approve to allow publishing, or reject with a required comment so the instructor can revise and resubmit.
- **Department scope:** You can view courses, sections, question banks, and results strictly within your own department.

## Instructor

- **Question bank:** Create, duplicate, archive, and version questions at `/teach/questions` (supports all 9 types, images, sanitized rich text, KaTeX math, Amharic Unicode, and `.csv`/`.xlsx` import with preview).
- **Quizzes:** Create drafts at `/teach/quizzes/new`, edit at `/teach/quizzes/[id]/edit`, preview with KaTeX math at `/teach/quizzes/[id]/preview`, submit for Department Head approval, then publish once approved. Published quiz question versions are locked.
- **Live monitor:** Watch active students at `/teach/quizzes/[id]/monitor` (real-time SSE). Record a reason to add time, unlock a session, or force-submit an attempt.
- **Grading & exports:** Run auto-grading, grade essays/short answers (with optional blind student names), release results at `/teach/quizzes/[id]/grading`, and export CSV/Excel reports at `/teach/quizzes/[id]/results`.

## Student

- **Starting an exam:** Open `/student/quizzes`, select an assigned quiz, read the rules, and click **Attempt quiz** (enter the access code if required).
- **During the exam:** Answers save automatically (`Saved` / `Saving` / `Offline`). Unsent answers are queued safely in IndexedDB and synced when reconnected. Clearing an answer, flagging questions, and reviewing the summary page before final submit are all available. The server controls the timer regardless of the computer's clock.
- **Results & appeals:** Check `/student/results` once your instructor releases results. Use **Request review** to submit an appeal if needed.
- **Shared lab computers:** Always click **Sign out** when finished; signing out revokes your session and clears unsent offline exam data from the browser.
