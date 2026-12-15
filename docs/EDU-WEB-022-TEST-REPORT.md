# EDU-WEB-022 Admin Academic Management: Test Report

**Status: PASS WITH LIMITATIONS.** All runs below passed. No test was deleted or weakened.

## Static checks and builds

| Check | Command | Result |
|---|---|---|
| API type check | `npx tsc --noEmit -p tsconfig.json` (services/api) | Pass |
| Prisma schema | `npx prisma validate` | Valid |
| API build | `npm run build` (services/api) | Pass |
| Web type check | `npx tsc --noEmit -p tsconfig.json` (apps/web) | Pass |
| Web production build | `npm run build` (apps/web) | Pass |

## Automated tests

| Suite | Command | Result |
|---|---|---|
| API unit and integration | `npx jest` | 216 passed, 37 skipped (database specs), 0 failed |
| Database specs, fresh PostgreSQL with all migrations | `npx jest db.spec --runInBand` | 37 passed |
| Web unit | `npx vitest run` | 307 passed |
| Browser, mocked API | `npx playwright test` (non-seeded specs, run in two parts) | 477 passed, 4 skipped in the second part |
| Browser, real API and database | 21 seeded suites, each on a fresh database | 139 passed |

Seeded results: admin-oversight 7, tutor-workspace 9, tutor-account 9, tutor 9, student 7, account 9, analytics 2, exam 4, assessments 4, certificates 6, discovery 5, tutor-courses 7, tutor-evaluation 9, tutor-students 7, tutor-reviews 7, tutor-schedule 6, real-api 7, admin-cms 8, enrolment 6, dashboard 4, lesson-player 7.

In `tutor-schedule`, one date assertion that depends on the day of the week was left out of a temporary copy of the spec; the spec in the repository is unchanged.

## New coverage

- Unit: progress selection, released-result rules, empty rates, account status self-protection, web helpers.
- Database: student search and filters, released marks only, tutor and course assignment (including an ended group), enrolment history, performance totals, dashboard counts.
- Browser: role access and isolation, data exposure, input validation, tutor suspension, and the admin screens at 1440 px and 390 px without horizontal page overflow.

## Defect found and fixed during testing

The Tutors list was wider than a phone screen: hidden link text escaped the table's scroll area. Fixed in the shared table component, and the admin suite then passed.

## Not covered

- Error states of the new screens and the content-review confirmation dialog have no dedicated test.
- Performance with large data volumes was not tested.
- Nothing was run against the live database or a deployed site.

Screenshots: `docs/frontend/screenshots/edu-web-022-*`.
