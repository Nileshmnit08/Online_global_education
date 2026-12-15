# EDU-WEB-019 Test Report

**Status: PASS WITH LIMITATIONS** (13 December 2026). Everything run passed. The limitations are what could not be run or checked. All database tests used throwaway local PostgreSQL; the live database was not touched.

## Results

| Check | Command | Result |
|---|---|---|
| API type check | `npx tsc --noEmit -p tsconfig.json` | No errors |
| API tests | `npx jest` | 189 passed, 8 skipped (the database specs, run below) |
| API database specs | `npx jest db.spec --runInBand` with `TEST_DATABASE_URL`, all migrations applied | 8 passed (3 for migration 0030, 5 for tutor access) |
| Web type check | `npx tsc --noEmit` | No errors |
| Web unit tests | `npx vitest run` | 304 passed |
| API and web builds | `npm run build` | Both succeed |
| Browser tests, mocked API | `npx playwright test` | 472 passed, 121 skipped |
| Browser tests, real database | 18 seeded suites, one fresh database each | 117 passed |

The 121 skipped in the mocked run are the 117 real-database tests, which ran separately as the last row, and 4 registration tests (below).

## Real-database suites

account 9, admin CMS 8, analytics 2, **assessments 4**, dashboard 4, discovery 5, enrolment 6, exam 4, lesson player 7, real API 7, student 7, tutor account 9, tutor courses 7, tutor evaluation 9, tutor reviews 7, tutor schedule 6, tutor 9, tutor students 7.

The student foreign keys are no longer removed by the setup scripts, so these ran on the schema the migrations produce. The lesson player and dashboard suites pass, covering the requirement not to break lesson playback or progress.

## What the new tests cover

| Correction | Test |
|---|---|
| Migration 0030: keys point at `users`, re-runnable, aborts on a non-user row | `student-foreign-keys.db.spec.ts` |
| E1 to E5 | `student-exposure.spec.ts` |
| Keys held back while open, released once closed | `assessments-seeded.spec.ts` |
| Written answer saved, reloaded and submitted | `assessments-seeded.spec.ts` |
| Attempt states, filters, resume, attempt history | `mocked.spec.ts`, `exam.test.ts` |
| Assignment summary and Under Review filter | `mocked.spec.ts` |
| Dashboard card and shortcuts | `dashboard.spec.ts` |

## Before and after probes

| Probe | Before | After |
|---|---|---|
| Student actions on a migrations-only database | Assignment start, answer save and exam start returned 500 | 201 |
| Examination API responses | Findings E1 to E4 present | All absent |

The probes are temporary scripts outside the repository, as are the database setup scripts for the seeded suites. CI does not run the database specs or the seeded suites.

## Not run

- 4 registration tests that need `E2E_REGISTER=1`. Registration code was not changed.
- Anything against the live database or deployed site.
- Browsers other than Microsoft Edge.
- File upload, which is not enabled.

No test was flaky in the final run.
