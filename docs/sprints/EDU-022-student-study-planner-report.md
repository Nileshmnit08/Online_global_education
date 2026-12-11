# EDU-022 — Student Learning Activity, Study Planner & Personal Learning Goals Report

**Sprint:** EDU-022  
**Module:** `services/api/src/modules/students/planner/`  
**Migration:** [0016_edu022_student_study_planner.sql](../../infra/database/migrations/0016_edu022_student_study_planner.sql)

---

## 1. REST Endpoints (`/api/v1/students/me/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/students/me/study-plan` | Bearer JWT | Daily, weekly, or monthly study plan |
| `POST` | `/api/v1/students/me/study-activities` | Bearer JWT | Create study activity |
| `PUT` | `/api/v1/students/me/study-activities/:id` | Bearer JWT | Update or reschedule study activity |
| `POST` | `/api/v1/students/me/study-activities/:id/complete` | Bearer JWT | Complete study activity |
| `POST` | `/api/v1/students/me/study-activities/:id/skip` | Bearer JWT | Skip study activity |
| `GET` | `/api/v1/students/me/learning-goals` | Bearer JWT | List personal learning goals |
| `POST` | `/api/v1/students/me/learning-goals` | Bearer JWT | Create personal learning goal |
| `PUT` | `/api/v1/students/me/learning-goals/:id` | Bearer JWT | Update learning goal progress/target |
| `GET` | `/api/v1/students/me/study-sessions` | Bearer JWT | List study session history |
| `POST` | `/api/v1/students/me/study-sessions/start` | Bearer JWT | Start live timer session |
| `POST` | `/api/v1/students/me/study-sessions/:id/stop` | Bearer JWT | Stop timer session |
| `POST` | `/api/v1/students/me/study-sessions/manual` | Bearer JWT | Record manual offline session |
| `GET` | `/api/v1/students/me/learning-activity` | Bearer JWT | Chronological learning activity timeline |
| `GET` | `/api/v1/students/me/study-summary` | Bearer JWT | Personal study summary metrics |
| `GET` | `/api/v1/students/me/study-reminders` | Bearer JWT | Get study reminder preferences |
| `PUT` | `/api/v1/students/me/study-reminders` | Bearer JWT | Update reminder preferences & quiet hours |

---

## 2. Integrity & Security Controls

- **Student-Owned Isolation:** All endpoints derive `studentId` from `authUser.userId`; cross-student access returns `403 Forbidden`.
- **No Overlapping Timer / Manual Double-Counting:** Only one `ACTIVE`/`PAUSED` `TIMER` session is permitted per student (`409 Conflict`), and manual sessions overlapping existing timer windows are rejected (`409 Conflict`).
- **Planner Independence:** Students may use the planner without an active enrolment; when `academicContextId` is provided, it is validated against active enrolments.
- **Pending Live Verification:** Applying `0016_edu022_student_study_planner.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending until database connectivity is configured.
