# EDU-SEC-031 — Test Report

Date: 2026-12-15. All runs used local throwaway PostgreSQL databases. The live database was not used.

## Results

| Check | Result |
|---|---|
| API type check, API build | Pass |
| New access tests (`classes-access.db.spec.ts`) | 11 passed |
| All class tests, including the new ones | 31 passed |
| API tests without a database | 225 passed, 106 skipped (database tests) |
| Web type check, build | Pass |
| Web unit tests | 336 passed |
| Browser, mocked API: tutor schedule, mocked, live classes | 275 passed |
| Browser, real local API: classes | 6 passed |
| Browser, real local API: student | 7 passed |
| Browser, real local API: dashboard | 4 passed |
| Browser, real local API: tutor | 9 passed |
| Browser, real local API: tutor schedule | 6 passed (one assertion that cannot hold on some weekdays is left out, as before) |

Database tests outside the classes module were not re-run.

## Scenarios covered

The new tests use the real application, sign-in and guards over HTTP. Each lapse is checked on detail, list and summary, then restored to confirm access returns.

| Scenario | Expected |
|---|---|
| Enrolled student and assigned tutor, inside the window | Link given |
| Enrolment dropped; enrolment completed | Withheld; tutor change 403 |
| Tutor approval suspended | Withheld for both; change 403 |
| Tutor removed from the course | Withheld for both; change 403 |
| Tutor account suspended | Student: withheld. Tutor: 401 |
| Student account suspended | Student: 401. Tutor: withheld; change 403 |
| Before the window | Student: no link. Tutor: link |
| Ended, completed, cancelled | No link for either |
| Administrator | No link |
| No token, malformed, expired, forged | 401 |
| Wrong role | 403 |
| Another student's or tutor's class | 404, no link in the response |

## Check that the tests detect the flaw

With the previous `classes.service.ts` restored, 9 of the 11 new tests failed. The two that passed cover sign-in, role and ownership checks, which were already correct. The fix was then restored and verified by file hash.
