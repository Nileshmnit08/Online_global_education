# EDU-LIVE-001 — Security & Authorization Tests

## Verified Controls

1. **Unauthenticated Redirect (E2E):** Visiting `/tutor/live-classes` without a session redirects to `/login?next=%2Ftutor%2Flive-classes` (**PASS**).
2. **Backend Scope & Ownership (`ClassesService` + `eligibility.ts`):**
   - `TutorClassesController` requires `@Roles('TUTOR', 'TEACHER')` and scopes queries to the authenticated tutor's `userId`.
   - `StudentClassesController` requires `@Roles('STUDENT')` and scopes queries to the authenticated student's `userId`.
   - `meetingUrl` is suppressed on student responses until the 15-minute join window (`canJoin: true`), and blocked if `joinBlocked` is true or status is `COMPLETED` / `CANCELLED`.
3. **Database-Backed Access Tests (`classes-access.db.spec.ts`):** **SKIPPED / BLOCKED** locally because `DATABASE_URL` in `services/api/.env` lacks valid credentials for live DB test execution.
