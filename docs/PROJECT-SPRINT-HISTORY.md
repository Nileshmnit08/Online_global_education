# Online Global Education — Sprint History (`EDU-WEB-015` – `EDU-WEB-037`)

> Grounded in `git log` (`HEAD` = `62e5446`) and `docs/EDU-*.md`. Local `PASS` counts reflect developer/test-DB runs recorded in the corresponding sprint test reports.

| Sprint | Objective | Git / Tree Status | Test & Verification Status | Outstanding Issues / Notes |
|---|---|---|---|---|
| **EDU-WEB-015** | Admin login (`/admin/login`), `admin:bootstrap` CLI, `/admin/courses` CMS, `/courses` | Committed (`5fc12b0`) | Passed in report (API 153, Web 293, mocked E2E 439, real-API 8/8) | Initial S3 tutor-course-claim gap later fixed in EDU-WEB-021 |
| **EDU-WEB-016** | Concurrency-safe course enrolment, cancel, admin enrolment list | Committed (`5fc12b0`) | Passed with limitations (API 160, Web 295, 15/15 seeded E2E) | No DB unique index on `student_course_enrolments` (uses advisory lock) |
| **EDU-WEB-017** | Student Learning Dashboard | Committed (`5fc12b0`) | Passed with limitations (Web 298, 10/10 seeded E2E) | — |
| **EDU-WEB-018** | Lesson Player & Learning Progress | Committed (`5fc12b0`) | Passed with limitations (API 163, Web 300, 17 DB suites) | — |
| **EDU-WEB-019** (+ `UPLOAD-01`) | Student assignments & exams, exam hardening (E1–E4), `0030` FK migration | Committed (`4ddc3be`) | Passed with limitations (API 189 + 8 DB specs) | No real object storage SDK configured (`409` on assignment upload complete) |
| **EDU-WEB-020** | Certificates, rules, PDF, public verification, admin revocation (`0031`) | Committed (`e5e2220`) | Passed with limitations | Real-time video watch-time enforcement added |
| **EDU-WEB-021** | Tutor Dashboard & Course Workspace (`tutor-course-access.ts` closing S3) | Committed (`e5e2220`) | Passed with limitations (API 211 + 29 DB specs) | — |
| **EDU-WEB-022** | Admin Academic Management (students, tutors, enrolments, performance) | Committed (`e5e2220`) | Passed with limitations | — |
| **EDU-WEB-023** | Notification centre, messages, announcements | Committed (`21073f6`) | Passed on throwaway DB (API 216 + 43 DB, Web 312, seeded E2E 147) | External email/push providers remain `Unconfigured*` |
| **EDU-WEB-024** | *No documentation present in `docs/`* | **UNKNOWN** | **UNKNOWN** | No sprint artifacts found |
| **EDU-WEB-025** | Class scheduling, booking, live sessions, class history | Core committed (`bd90b63`); class history fixes **uncommitted** | Passed locally (API 224 + 53 DB, Web 319, seeded E2E 153) | Class history docs (`EDU-WEB-025-CLASS-HISTORY-*.md`) uncommitted |
| **EDU-WEB-026** | Tutor courses page with teaching services | Committed (`1210559`) | Passed locally (API 225 + 71 DB, Web 328, seeded E2E 158) | — |
| **EDU-WEB-027** | Super Admin user/credential management (`account-admin`), role fixes | Committed (`62e5446`) | Passed locally (same build as 026) | — |
| **EDU-WEB-028** | Admin course creation wizard, curriculum editor, tutor assignment | **Uncommitted** in working tree / docs | Passed with limitations locally (API 225 + 78 DB, Web 331) | Awaiting commit & deployment |
| **EDU-WEB-029** | Enhanced student course discovery (`/courses`, `/student/explore`) | **Uncommitted** in working tree / docs | Passed with limitations locally (API 225 + 85 DB, Web 334) | Awaiting commit & deployment |
| **EDU-WEB-030** | Live Classes "Coming Soon" placeholders across portals | **Uncommitted** in working tree / docs | Passed (UI-only) | Superseded on `/parent/live-classes` by EDU-WEB-036 |
| **EDU-WEB-031 / SEC-031** | Virtual classroom & join authorization audit + `ClassesService.eligibility()` | **Audit BLOCKED**; `EDU-SEC-031` **uncommitted** | Partial local verification | Copied external meeting links remain usable until video tokens exist |
| **EDU-WEB-032** | Class lifecycle notifications & 24h/1h/15m reminders | **Uncommitted** | Passed locally (API 349, Web 336, mocked E2E 521) | Requires `NOTIFICATION_JOB_SECRET` cron trigger |
| **EDU-WEB-033** | Virtual Classroom Video & Audio (provider comparison) | **BLOCKED (Audit only)** | Not implemented | Recommends LiveKit Cloud + `0035_live_sessions.sql` |
| **EDU-WEB-034** | Fix dead fallback `API_URL` & null-author lesson query 500 | **Uncommitted** | Passed locally (API 349, Web 336) | — |
| **EDU-WEB-035** | Parent & Child Assignment Integration (`/parents/me/children/assignments`) | **Uncommitted** | Passed locally (API 359, Web 340, seeded E2E 6/6) | Requires `VIEW_ASSIGNMENTS` permission |
| **EDU-WEB-036** | Parent Live Classes (`/parents/me/children/classes`) | **Uncommitted** | Passed locally (API 370, Web 345, seeded E2E 5/5) | Read-only scheduled classes; no `meetingUrl` exposed |
| **EDU-WEB-037** | *No `EDU-WEB-037` sprint docs* (`EDU-037-FIX-01/02` were earlier DB health fixes) | Historical (`306f5f1`, `ae42854`) | — | — |
| **EDU-CATALOG-001** | International Course Catalogue (24 courses, 70 curriculum rows) | **Proposed / Uncommitted** | Schema audit only | Requires `course_offerings` migration & country/grade filters |
