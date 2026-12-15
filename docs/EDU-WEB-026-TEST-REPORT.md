# EDU-WEB-026 Tutor Courses and Teaching Services: Test Report

Date: 14 December 2026. All tests ran on this machine against mocks or throwaway local PostgreSQL. The live database was not used.

## Results

Run on one build holding 025, 026, 027 and the course visibility hotfix.

| Check | Result |
|---|---|
| API tests (database specs excluded) | 71 suites, 225 passed |
| Database tests | 10 suites, 71 passed |
| Type checks and production builds, API and web | no errors |
| Web unit tests | 26 files, 328 passed |
| Browser tests with a mocked API | 227 passed (`mocked.spec`), 275 passed and 4 skipped (other files) |
| Browser tests against a real API | 25 suites, 158 passed |

## This sprint's tests

| File | Covers |
|---|---|
| `tutor-services.db.spec.ts` | On the real schema: draft, price, submit, approve, deactivate, activate; a tutor cannot reach another tutor's service or link a course they do not teach |
| `tutor-services.integration.spec.ts` | Role test added: only tutors and teachers reach the service routes |
| `tests/teaching.test.ts` | Service states and figures |
| `tutor-services.spec.ts` | 12 browser tests: loading, empty, error, missing-approval states and the forms |
| `tutor-services-seeded.spec.ts` | 3 browser tests against the real API |

## Teaching-service and course ownership

- A tutor sees and changes only their own services (`tutor-services.db.spec`, `tutor-services-seeded`).
- A tutor sees only courses they teach, and editing another tutor's course is refused (`tutor-access.db.spec`, `tutor-workspace.db.spec`, `tutor-workspace-seeded`, 9 passed).

## Existing tests changed

| File | Change |
|---|---|
| `mocked.spec.ts` | Default responses for the new calls; the course search test counts within the "Your courses" list |
| `tutor-workspace-seeded.spec.ts` | Same scoping: the page now also lists teaching services |

The `tutor-workspace-seeded` test failed once for this reason before the change; 9 of 9 pass now.

## Not tested

- Nothing against the hosted database or deployment.
- Packages, group capacity, durations and languages have no screen.
- `PUT /tutors/me/services/:id` can still rewrite an approved public service without new approval. This predates the sprint and is open.

Screenshots: `docs/frontend/screenshots/edu-web-026-*`.

## Commit

Local commit `1210559` on `main`, not pushed. At that commit alone: API and web type checks, API tests and web unit tests passed.
