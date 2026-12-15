# EDU-WEB-018 Test Report: Lesson Player & Learning Progress

**Final status: PASS WITH LIMITATIONS** (13 December 2026)

Database tests ran on a throwaway local PostgreSQL. Nothing was written to the live database, committed, pushed or deployed.

## Summary

| Check | Result |
|---|---|
| API type check and build | Pass |
| API tests | 63 suites, 163 tests pass |
| Web type check | Pass |
| Web unit tests | 21 files, 300 tests pass |
| Web production build | Pass |
| Lesson rules against a real API | 26 of 26 pass |
| New mocked lesson player tests | 10 of 10 pass |
| New lesson player tests against a real API | 7 of 7 pass |
| Full mocked browser suite | 467 pass, 117 skipped (database suites, run separately) |
| All 17 database suites | 113 of 113 pass |

One assertion in the tutor schedule suite cannot hold on a Sunday, the day of this run. It was left out of a temporary copy; the file in the repository is unchanged.

## Required test cases

| # | Case | Result |
|---|---|---|
| 1 | Only signed-in students reach the learning page | Pass: anonymous request answers 401 |
| 2 | Student opens an enrolled course | Pass |
| 3 | No access to another student's course or progress | Pass: 403 without enrolment; the other student's progress and history are empty |
| 4 | Correct modules and lessons | Pass |
| 5 | Video and other content loads | Pass with a limit: playback, resume and retry tested with a generated test clip; no hosted video exists to test |
| 6 | Previous and next lesson | Pass |
| 7 | Completion saved to the database | Pass |
| 8 | No duplicate completion | Pass, including five simultaneous completions: one row, one history event |
| 9 | Progress recalculated accurately | Pass: 25%, 50%, 100%; a republished course is measured against its new version |
| 10 | Progress survives sign-out and refresh | Pass |
| 11 | Unavailable or unpublished lessons refused | Pass with a note: never-published courses and old version lessons are refused. A student already enrolled keeps access when a course is unpublished (existing rule) |
| 12 | Empty course and API errors | Pass |
| 13 | Desktop and mobile layouts | Pass |
| 14 | Login, enrolment and dashboard still work | Pass |
| 15 | Production build and backend tests | Pass |

## Problems found and fixed during testing

| Problem | Fix |
|---|---|
| Creating a linked video resource failed with a server error: the status `ACTIVE` is not allowed by the database | Saved as `READY` or `DRAFT`; test added |
| A very long title pushed the page wider than the screen | Text now wraps |
| Two test errors (a hidden mobile copy was selected; wrong expected page after logout) | Tests corrected |

The same invalid `ACTIVE` status is used by the **assignment** file upload. It is outside this sprint and is covered by EDU-WEB-019-UPLOAD-01.

## Screenshots

`docs/frontend/screenshots/edu-web-018-*`

## Limitations and blockers

The nine limitations in the [implementation report](EDU-WEB-018-IMPLEMENTATION-REPORT.md) stand. The ones that matter most before release:

1. No file hosting exists, so uploaded lesson media cannot be served.
2. No admin screen adds video or files to a lesson.
3. The tutor access hole reported in EDU-WEB-015 is still open.

No blocker prevents the approved scope of this sprint.
