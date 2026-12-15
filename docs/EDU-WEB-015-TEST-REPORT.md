# EDU-WEB-015 — Test Report: Admin Access & Course Management CMS

**Status: PASS WITH LIMITATIONS.** The work passes on a throwaway PostgreSQL built from the repository's migrations. It is not deployed, no administrator exists in production yet, and one reproduced security defect remains open (S3).

All database tests used synthetic data on a local embedded PostgreSQL. No account or course was created in the live database. The live site was only read.

## 1. Results

| Check | Result |
|---|---|
| API typecheck | Pass |
| API tests (Jest) | 60 suites, 153 tests passed |
| Web typecheck | Pass |
| Web unit tests (Vitest) | 293 passed |
| Web production build | Pass |
| Browser tests with a mocked API (includes 10 new) | 439 passed, 0 failed; 100 database-backed tests skipped in this run |
| New end-to-end API script: provisioning, authorisation, course lifecycle | 46 of 46 passed |
| New browser tests against the real API | 8 of 8 passed |

## 2. Required scenarios

| Scenario | Covered by |
|---|---|
| Admin login, invalid password, non-admin attempt | API script, browser tests |
| Unauthorised admin route and API access (anonymous 401; student, tutor, parent 403) | API script, browser tests |
| No admin self-registration | API script, existing browser test |
| Dashboard figures match the database | API script (course counts) |
| Create, edit, save draft, publish, unpublish, archive, restore | API script, browser tests |
| Draft, unpublished and archived courses hidden from the public | API script, browser tests |
| Course detail; public outline withholds lesson text | API script, browser tests |
| Empty catalogue, server error, malformed response, no response, retry | Mocked browser tests |
| Provisioning refuses an existing email and a second administrator | Unit tests, API script |
| Responsive (no sideways page scroll at 390 px) | Browser tests; wide tables scroll inside their card |

## 3. Regression, including EDU-WEB-014

Each database-backed suite ran against a fresh database.

| Suite | Result |
|---|---|
| tutor-seeded | 9 passed |
| student-seeded | 7 passed |
| account-seeded | 9 passed |
| analytics-seeded | 2 passed |
| exam-seeded | 4 passed |
| discovery-seeded | 5 passed (repeated after the final build) |
| tutor-courses-seeded | 7 passed |
| tutor-students-seeded | 7 passed |
| real-api | 7 passed |
| tutor-reviews-seeded | 7 passed, after also running `seed-eval.js`, which creates accounts this seed needs |
| tutor-evaluation-seeded | 9 passed **with the refresh rate limit raised** |
| tutor-account-seeded (EDU-WEB-014) | 9 passed **with the refresh rate limit raised** |
| tutor-schedule-seeded | 6 passed **with one assertion removed** |

About the three qualified results:

- **Rate limit:** the API allows 20 session refreshes a minute per address, and every full page load in these tests uses one. With the limit in place, a test late in each suite shows "We could not check your session". For the rerun the limit was raised in the built output only, then restored; no source file changed. Users behind one shared address could meet the same limit.
- **Date:** one schedule test assumes next Monday is not in the current week. The run was on a Sunday. The assertion was removed in a temporary copy, deleted afterwards. The unchanged test should be rerun on another weekday.

## 4. Not tested

- The deployed site with these changes, and the production database schema.
- The provisioning command's interactive password prompt (its environment-variable path was tested).
- Browsers other than Edge; screen readers.
- Load, and concurrent editing of one course by two administrators.
- The "browser reports offline" case described in the audit report.

## 5. Security verification

- Passed: admin routes refuse anonymous, student, tutor and parent callers; self-registration refuses `SUPER_ADMIN`; status cannot be set through the edit route; drafts are not listed or readable by the public; publish, unpublish, archive and restore are audited; provisioning output contains no password.
- **Failed, not fixed:** a new tutor account gained read and edit access to a draft course by naming it as their expertise (finding S3, existing behaviour). Findings S2, S4, S5 and S6 also remain open.

## 6. Screenshots

In `docs/frontend/screenshots/`, prefix `edu-web-015-admin-`: `login`, `dashboard`, `courses`, `editor`, `preview` and `public-details` (desktop and mobile), and `public-catalogue` (desktop). They show test data.
