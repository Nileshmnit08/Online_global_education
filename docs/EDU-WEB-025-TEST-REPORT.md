# EDU-WEB-025 Class Scheduling, Booking & Live Sessions: Test Report

All tests ran on this machine against mocks or throwaway local PostgreSQL. No account was created on, and nothing was read from, the live database.

## Results

All passed on 14 December 2026.

| Check | Command | Result |
|---|---|---|
| API tests | `npx jest` | 71 suites, 224 passed; 53 database tests skipped here and run below |
| Class tests after the last API change | `npx jest classes` | 8 passed |
| Database tests (all migrations including 0033) | `jest db.spec` on embedded PostgreSQL | 7 suites, 53 passed |
| Prisma schema | `npx prisma validate` | valid |
| Type checks | `npx tsc --noEmit` in API and web | no errors |
| Production builds | `npm run build` in API and web | succeeded |
| Web unit tests | `npx vitest run` | 24 files, 319 passed |
| Browser tests with a mocked API | Playwright | 482 passed, 4 skipped |
| Browser tests against a real API and fresh database | 23 `*-seeded` and `real-api` suites | 153 passed |

The full `npx jest` run was made before the last change to the class service; the class tests and database tests were run again after it.

## New tests

| File | Covers |
|---|---|
| `services/api/src/modules/classes/tests/slots.spec.ts` | Slot rules: availability windows, both people's classes, buffer, daily and consecutive limits, notice and booking window |
| `services/api/src/modules/classes/tests/classes.db.spec.ts` | On a real database: availability, eligibility, rejection of bad times, double booking, simultaneous requests, isolation, reschedule, cancellation and freed slot, administrator cancel, meeting link, completion, summary, reminders |
| `apps/web/tests/classes.test.ts` | Time zone and date handling, status labels |
| `apps/web/e2e/classes-seeded.spec.ts` | Real API and browser: 401 and 403, double booking, privacy, join window, student, tutor and administrator journeys, 390px width |

## Final verification before commit (14 December 2026)

Run again on one build holding 025, 026, 027 and the course visibility hotfix. These figures replace the table above as the release evidence.

| Check | Result |
|---|---|
| API tests (`jest`, database specs excluded) | 71 suites, 225 passed |
| Database tests, all migrations on embedded PostgreSQL | 10 suites, 71 passed |
| Type checks and production builds, API and web | no errors |
| Web unit tests | 26 files, 328 passed |
| Browser tests with a mocked API | 227 passed (`mocked.spec`) and 275 passed, 4 skipped (other 14 files) |
| Browser tests against a real API, fresh database per suite | 25 suites, 158 passed |

**Scheduling and availability integration** is covered on the real schema by `classes.db.spec` (only times inside the tutor's availability can be booked; double and simultaneous bookings are refused; cancelling frees the slot) and in the browser by `classes-seeded` (6 passed).

**Fixed during verification:** the reschedule step in `classes-seeded` failed late in the day because fewer than four times were left today. The test now moves to later dates first. Application code was not changed.

## Existing tests changed

These asserted the screens that said no class system existed. They now assert the real behaviour; a failed request must still show "—" and never zero.

| File | Change |
|---|---|
| `mocked.spec.ts` | Default class responses; dashboard figures asserted from records; one test added for a failed summary |
| `tutor-schedule.spec.ts` | The "missing class API" group replaced with tests of lists, unknown and cancelled classes, and confirmation before cancelling; calendar note text |
| `tutor-reviews.spec.ts` | "Completed classes" shows the count; one test added for a failed summary. Attendance is still "—" |
| `tutor-seeded`, `student-seeded`, `tutor-reviews-seeded`, `tutor-schedule-seeded` | Dashes and "not connected" texts replaced with zero or empty lists confirmed by the class records |

## Found by testing and fixed

- The booking form's meeting-link hint made the "Student" field label ambiguous.
- The class detail page had no page heading.
- The reschedule picker offered the class's own current time, which was then refused. It is no longer offered.
- A selected calendar day hid its class dot, and a dashboard footnote still said classes did not exist (screenshot review).

## Not tested

- No real meeting tool: links are test addresses and no video call was made.
- Nothing against the hosted database or deployment. Migration 0033 has only run on local PostgreSQL.
- Behaviour across a daylight-saving change.
- One assertion in `tutor-schedule-seeded` ("this week has no Monday yet") is left out of the run because it fails on some weekdays. It predates this sprint.
- Load: simultaneous booking was checked with pairs of requests, not many at once.

Screenshots: `docs/frontend/screenshots/edu-web-025-*`.

## Commit

Local commit `bd90b63` on `main`, not pushed. At that commit alone: API and web type checks, API tests and web unit tests passed.
