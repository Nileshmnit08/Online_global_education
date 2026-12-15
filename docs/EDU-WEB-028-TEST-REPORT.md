# EDU-WEB-028 — Test Report

**Status: PASS WITH LIMITATIONS.** All database tests used a throwaway local PostgreSQL built from `infra/database/migrations`. No accounts were created on, and nothing was written to, the live database. Nothing was pushed or deployed.

## Results (working tree on top of `62e5446`)

| Check | Result |
|---|---|
| API type check and build | Pass |
| API unit tests | 71 suites, 225 passed |
| API database tests | 11 suites, 78 passed (7 new) |
| Web type check and production build | Pass |
| Web unit tests | 26 files, 331 passed (3 new) |
| Browser tests without a database | 502 passed, 4 skipped |
| Browser tests against a seeded database | 25 suites, 160 passed (2 new) |

## The brief's list

| Area | Covered by |
|---|---|
| Create, edit, save draft | Browser: `admin-cms-seeded` (four-step wizard with tutor assignment) |
| Publish, unpublish, archive | Browser and database |
| Modules and lessons, reorder | Database; browser (survives a reload) |
| Assign tutor, tutor isolation | Database; browser |
| Public visibility | Browser and database |
| Enrolment and lesson progress regression | Database; `enrolment-seeded`, `lesson-player-seeded` |
| Review submission and rejection | Database; browser (submission) |
| Filters and statistics | Database; browser |
| Phone layout (no sideways scroll) | Browser, on the course screens |

## Changes to existing tests
`admin-cms-seeded` now walks the four-step wizard and has two new tests (curriculum, review). Its run needs an approved tutor, so the local harness seeds one. No test was removed or weakened.

## Screenshots
`docs/frontend/screenshots/edu-web-028-*` (test accounts and test data only).

## Not tested
- The live site and live database.
- Real devices and browsers other than Edge.
- Screen-reader behaviour of the tutor dialog beyond role and name checks.
- A harness note: one assertion in `tutor-schedule-seeded` is left out of runs because it fails on some weekdays (from EDU-WEB-025).
