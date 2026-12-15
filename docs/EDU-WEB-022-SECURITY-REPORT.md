# EDU-WEB-022 Admin Academic Management: Security Report

**Status: PASS WITH LIMITATIONS.** Checked against a disposable local PostgreSQL database. The live database was not accessed.

## Design

- Every new route requires an authenticated `SUPER_ADMIN` or `PLATFORM_ADMIN`. Roles are re-read from the database on each request.
- The new module only reads. All writes go through routes that already existed.
- The administrator's identity comes from the session. No role or actor ID is taken from the browser.
- Marks are returned only for released work. Questions, answer keys, rubrics, private evaluator notes and password data are not selected.
- Filters and page sizes are validated (page size at most 100); unknown parameters are rejected.

## Required tests

"Browser suite" is `e2e/admin-oversight-seeded.spec.ts`, run against the real API.

| # | Requirement | Evidence | Result |
|---|---|---|---|
| 1 | No admin API without sign-in | browser suite: every oversight route and admin write returns 401 | Pass |
| 2 | Students refused | same calls return 403 | Pass |
| 3 | Tutors refused | same calls return 403 | Pass |
| 4 | Admin actions need permission | existing permission guard, unchanged; self status change returns 403 | Pass |
| 5 | Student private information not public | follows from 1 to 3 | Pass |
| 6 | Course ownership cannot be bypassed | tutor and student changing a course's tutor: 403; EDU-WEB-021 suite still passes | Pass |
| 7 | Unauthorized enrolment changes rejected | tutor and student: 403; oversight has no write route (404) | Pass |
| 8 | Answer keys protected | seeded secrets and answer fields absent from all admin responses | Pass |
| 9 | Unreleased results private | evaluated, unreleased attempt shows no marks in API or page; database spec | Pass |
| 10 | Certificate revocation restricted | tutor, student and visitor refused | Pass |
| 11 | Sensitive actions auditable | unit test: account status change writes an audit entry with actor, old and new value and reason; certificate revocation history from EDU-WEB-020 | Pass |

## Hardening added

An administrator could previously change the status of their own account, and a non-super administrator with the permission could change a super administrator's. Both are now refused.

## Open findings (not introduced or widened by this sprint)

| Severity | Finding | Action before |
|---|---|---|
| Medium (latent) | The administrator enrolment APIs trust the client's `x-institution-id` header. Only super administrators can reach them today. | granting institution administrators `enrolment.manage` |
| Low | No migration grants permissions to roles, so platform administrators cannot use permission-based APIs. | relying on platform administrators for those tasks |
| Low | Viewing student records is not itself audit-logged. | if policy requires access logging |
| Dependency | `npm audit` for the API reported 11 existing issues (7 high, 4 moderate) when last run in EDU-WEB-021. No dependency was added here. | next dependency review |
