# EDU-WEB-017 Test Report: Student Learning Dashboard

**Final status: PASS WITH LIMITATIONS** (13 December 2026)

Database tests ran on a throwaway local PostgreSQL. Nothing was written to the live database, committed, pushed or deployed.

## Summary

| Check | Result |
|---|---|
| Web type check | Pass |
| Web unit tests | 20 files, 298 tests pass |
| Web production build | Pass |
| API tests (API unchanged this sprint) | 61 suites, 160 tests pass |
| New mocked dashboard tests | 10 of 10 pass |
| New dashboard tests against a real API | 4 of 4 pass |
| Full mocked browser suite | 455 pass, 2 interrupted and then pass on rerun, 110 skipped (database suites, run separately) |
| Student-facing database suites | 10 of 10 pass |

The ten database suites: student, tutor, account, analytics, exam, discovery, enrolment, dashboard, admin CMS, real-API. The other tutor suites were last run for EDU-WEB-016; this sprint did not change tutor screens.

## Required test cases

| # | Case | Result |
|---|---|---|
| 1 | Authenticated access | Pass |
| 2 | Unauthenticated restriction | Pass: sent to log in and returned; API answers 401 |
| 3 | Student-specific enrolments | Pass |
| 4 | No enrolments | Pass |
| 5 | Multiple courses | Pass |
| 6 | Status and progress accuracy | Pass: figures followed real lesson completions (25%, then 50%) |
| 7 | Course navigation | Pass |
| 8 | Loading, failure, retry | Pass (mocked) |
| 9 | Student A cannot see Student B | Pass: empty on screen and from the API; 403 on the other's outline and lesson |
| 10 | Mobile and desktop | Pass at 360, 390, 768 and 1440px |
| 11 | Login, registration, enrolment | Pass |
| 12 | Build and backend tests | Pass |

## Problems found and how they were resolved

| Problem | Resolution |
|---|---|
| Very long names made the dashboard scroll sideways | Fixed: titles now wrap |
| The new "My Profile" quick link matched the same test locator as the sidebar link | Test now targets the sidebar (`e2e/real-api.spec.ts`, one line) |
| Two tests in untouched areas failed with `ERR_NETWORK_IO_SUSPENDED` while the computer was sleeping | Passed 6 of 6 on rerun with the computer awake |
| Test database failed to start from a leftover data folder | Test harness issue; stale throwaway folders removed |

## Screenshots

`docs/frontend/screenshots/edu-web-017-*`

## Limitations

See the Implementation Report. Before deployment: the tutor access hole reported in EDU-WEB-015 is still open.
