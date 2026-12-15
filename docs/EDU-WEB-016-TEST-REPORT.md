# EDU-WEB-016 Test Report: Student Enrolment & Course Registration

**Final status: PASS WITH LIMITATIONS** (13 December 2026)

All database tests ran on a throwaway local PostgreSQL. No account or record was created on the live database. Nothing was committed, pushed or deployed.

## Summary

| Check | Result |
|---|---|
| API type check | Pass |
| API unit and integration tests (Jest) | 61 suites, 160 tests pass |
| API build | Pass |
| Web type check | Pass |
| Web unit tests (Vitest) | 19 files, 295 tests pass |
| Web production build | Pass |
| Enrolment checks against real API and database | 35 of 35 pass |
| Mocked browser suite | 446 pass, 1 stalled then passed on rerun, 106 skipped (they need a database and are run separately) |
| Database-backed browser suites | 15 of 15 pass, two with the adjustments below |

**Adjustments needed to get those results**

- `tutor-evaluation-seeded` and `tutor-account-seeded` exceed the 20-per-minute session refresh limit. The limit was raised in the built test copy only, then restored.
- `tutor-schedule-seeded` has one assertion that fails on Sundays. It was run from a temporary copy without that line. The committed test is unchanged and will still fail on Sundays.
- `tutor-reviews-seeded` needs `seed-eval` run before `seed-reviews`.
- The stalled mocked test (`student account`, 360px, security settings) ran for 6 minutes once, then passed twice in seconds. The cause was not found.

## Required test cases

| # | Case | Result and evidence |
|---|---|---|
| 1 | Authenticated enrolment | Pass: API probe and browser journey |
| 2 | Unauthenticated attempt | Pass: 401 from the API; the browser returns to the course after log-in |
| 3 | Duplicate enrolment | Pass: 409; six simultaneous requests produced one record |
| 4 | Unpublished course | Pass: 400 |
| 5 | Archived course | Pass: 400 |
| 6 | My Courses listing | Pass |
| 7 | Enrolment history | Pass: cancelled and new records both listed |
| 8 | Data isolation | Pass: another student sees nothing, and gets 404 trying to cancel |
| 9 | Unauthorised API access | Pass: tutor and parent 403; admin records 401 or 403 for others |
| 10 | Cancellation | Pass: access removed; completed (409) and administrator-arranged (403) refused |
| 11 | Invalid course ID | Pass: 400 malformed, 404 unknown |
| 12 | API failure and retry | Pass (mocked) |
| 13 | Responsive layout | Pass at 390px and 768px, including very long titles |
| 14 | EDU-WEB-015 regression | Pass: discovery and admin CMS suites |
| 15 | Authentication regression | Pass: account and real-API suites |
| 16 | Production build | Pass |

The completed and administrator-arranged cases were set up by editing the throwaway database, because the application cannot create those states.

## Defect found and fixed during testing

A very long course title without spaces made My Courses scroll sideways by 289px at tablet width. Titles now wrap.

## Screenshots

`docs/frontend/screenshots/edu-web-016-*`

## Limitations

See the Implementation Report. The most important one before any deployment: the tutor access hole reported in EDU-WEB-015 is still open.
