# EDU-PERF-004 — Security Results

Scope: the changes of this sprint only (new API routes, rewritten queries, client caching and invalidation). Everything was exercised against a **throwaway local PostgreSQL** with synthetic accounts. No production data, credentials or hosted database were touched. No secrets or environment values appear in this document or in `docs/evidence/EDU-PERF-004/`.

## Results

| # | Check | Method | Result |
|---|---|---|---|
| 1 | `GET /tutors/me/assignments/submissions` returns only the caller's own assignments' submissions | Equivalence run (`equiv.js`): the old per-assignment results and the new endpoint for the same tutor (15 = 15 submissions, 51 assignments); tutor B and a tutor with no profile each get 0 | **PASS** |
| 2 | Same endpoint refuses a student and an anonymous caller | Live: student → 403, anonymous → 401; real-backend Playwright test also asserts 401 without a token on three tutor routes | **PASS** |
| 3 | A tutor who left a course no longer sees its submissions; a non-admin sees only courses they teach; an admin sees only assignments they created; DRAFT/CANCELLED excluded | `tutor-submissions.spec.ts` (7 tests) | **PASS** |
| 4 | `tutorCourseIds` (course access) rewritten from 4 statements to 1 without changing who has access | DB tests in `tutor-access.db.spec.ts` (same three sources and conditions; single-statement and no-profile cases) and the whole API suite | **PASS** |
| 5 | `getCourseCatalogueItem` rewritten to one raw statement without changing what any viewer can read | `course-catalogue-item.db.spec.ts` (5 equivalence tests against the old shape) | **PASS** |
| 6 | `POST /tutors/me/expertise/batch` keeps single-route authorization and validation; a course link is refused (403) per item; items succeed or fail independently; 1–30 items; nested validation | 5 new tests in `tutors.service.spec.ts`; real-backend UI run `tutor-expertise-real.spec.ts` (duplicate refused, remove, approval) | **PASS** |
| 7 | Course create batching keeps the ownership and expertise checks and does not change the stored data | `tutor-courses.spec.ts` incl. new "one insert each" test; real-backend `course-create-real.spec.ts` (tutor B cannot use tutor A's subject or courses) | **PASS** |
| 8 | Assignment target and enrolment checks batched without letting a tutor target a student outside the course | `tutor-assignments.spec.ts` | **PASS** |
| 9 | No unsafe caching of private data | Only the public catalogue lists (subjects, pathways, levels, countries) got a client `staleTime` of 10 minutes. Every user query is still keyed `[user.id, path]`. **No `Cache-Control` header was added anywhere**: an experiment on the public catalogue was reverted because a browser max-age could show stale admin lists | **PASS** (by code review; no automated test asserts headers) |
| 10 | Authn/authz not weakened | New routes use the existing guards and role lists; no guard, role, throttle, cookie or CORS setting was edited. The batch route and the submissions route sit behind the same JWT guard | **PASS** |
| 11 | Timeouts not raised to hide errors; no mock data for failing APIs; no auto-retry of create/publish | Client `REQUEST_TIMEOUT_MS` (15 s) unchanged; mutations have no retry; failures render error states (mocked specs "a failed … shows the error" pass) | **PASS** |
| 12 | Success claimed only after backend confirmation | Expertise batch maps the server's per-item results; a request failure marks every item "not added"; mocked + real specs | **PASS** |
| 13 | Stale-data regression after grading | Found and fixed during this sprint: the new list was not invalidated by evaluate/return. Covered by `tutor-evaluation.spec.ts` | **PASS (fixed)** |
| 14 | Full API suite | `jest --runInBand` on a fresh DB: 107 suites, 618 tests, 0 failures (`api-jest-output.txt`) | **PASS** |
| 15 | Rate-limit behaviour | `identity/refresh` is limited to 20/min per client and login to 10/min; the real-backend runs hit both, and the UI shows "We could not check your session" rather than an unauthenticated page of data. Left unchanged | **PASS** (observed); production `THROTTLE_LIMIT` **NOT VERIFIED** |
| 16 | Production behaviour of any of the above | No production access | **BLOCKED** |

## Findings and notes

- **Privacy by design (not a defect):** `/tutor/progress` labels students `Student <id prefix>` because the analytics API deliberately names no student to a tutor. Names a tutor may see come from `/tutors/me/students`. Unchanged. (The earlier audit text that called this a defect is corrected.)
- The new submissions route returns the same submission fields that the per-assignment route returned to the same tutor; it adds no new field.
- Admin roles (`PLATFORM_ADMIN`, `SUPER_ADMIN`, `INSTITUTION_ADMIN`, `ACADEMIC_MANAGER`) may call the new route, as they may call the per-assignment route, and see only assignments they created.
- Not tested: a penetration-style test of the new routes with malformed bodies beyond the DTO validation tests; load testing; production CORS/cookie settings.
