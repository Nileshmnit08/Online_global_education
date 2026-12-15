# EDU-WEB-034 — Test Report

Date: 2026-12-15. All writes used a throwaway local PostgreSQL. Production received read-only requests only.

## 1. Reproduction and proof

| Check | Result |
|---|---|
| Web built with `VERCEL=1`, no `API_URL`, before the fix | Your error message; every API request `404 DEPLOYMENT_NOT_FOUND` |
| Same build after the fix | All four requests 200; page shows the empty catalogue |
| New database test against the previous query | **500** for a lesson with no author |
| Same test with the fix | Passes |

## 2. Automated results

| Suite | Result |
|---|---|
| API unit and database tests, one file at a time | 88 suites, 349 passed |
| Web unit tests | 336 passed, 2 skipped (the opt-in live check) |
| Live check of the fallback address | 2 passed |
| Type checks and builds, API and web | Passed |
| Browser, mocked API | 521 passed, 166 skipped, 3 failed; the 3 passed after the changes below |
| Browser, real local API: discovery, admin course management, enrolment | 6, 10 and 6 passed |
| Browser, real local API: all portals, classes, tutor account | 7, 6 and 9 passed |
| Browser, real local API: communications, account | 9 and 9 passed after the changes below |

The first runs found outdated expectations from unreleased work, not from this fix: notification labels and a 404 (EDU-WEB-032), and the "Coming soon" menu link (EDU-WEB-030). One analytics layout test timed out once and passed on rerun. The full mocked run was not repeated after those edits.

The web app has no component test setup; page states are covered by browser tests.

## 3. Real API and web app, local data

| Check | Result |
|---|---|
| Published course listed; draft absent | Pass |
| Search by title, code, description | Pass |
| Subject filter, academic level filter, both with search | Pass |
| A different subject excludes the course | Pass |
| No match, then "Clear search and filters" | Pass |

Archived courses are covered by the database tests. Pagination was not exercised against the real API with more than one page.

## 4. Screenshots

In `docs/frontend/screenshots/`:

- `edu-web-034-courses-loaded.png` — courses loading (local test data)
- `edu-web-034-fallback-build-before.png` — the error
- `edu-web-034-fallback-build-after.png` — the same build after the fix, against the live API

## 5. Not verified

- The deployed site with this fix: nothing was deployed.
- Which address you saw the error on.
- Vercel server logs.
