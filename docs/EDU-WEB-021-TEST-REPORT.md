# EDU-WEB-021 Tutor Dashboard: Test Report

Status: **PASS WITH LIMITATIONS**

| Check | Command | Result |
|---|---|---|
| API types, schema, build | `tsc --noEmit`, `prisma validate`, `npm run build` | Pass |
| API tests | `npx jest` | 211 passed, 29 skipped (database tests) |
| Database tests | `npx jest db.spec --runInBand` | 29 passed |
| Web types and build | `tsc --noEmit`, `npm run build` | Pass |
| Web unit tests | `npx vitest run` | 304 passed |
| Mocked browser tests | `npx playwright test` | 477 passed, 136 skipped (need a backend) |
| Real-backend browser tests | 20 seeded suites, fresh database each | 132 passed |

## Failures found and resolved

- Older assessment and phase 6 tests created exams as a tutor without a course. That is the hole now closed; they name the course.
- A badly quoted edit garbled the note on the students page; two tests caught it.
- `tutor-students-seeded` looked for the first list item on the student page, which is now the enrolment list. The selector was narrowed.
- The first full regression was cut off when the session ended. The unfinished suites were run afterwards.

## Limits of the evidence

- The submit-for-review check was added during the first regression run. The unit and integration tests and the tutor workspace suite ran with it; suites finished earlier in that run did not.
- `tutor-schedule-seeded` runs without one date-dependent assertion that cannot hold on a Sunday.
- Nothing was tested on Vercel or against live data.

Screenshots: `docs/frontend/screenshots/edu-web-021-*`.
