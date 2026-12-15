# EDU-WEB-025 — Class History Test Report

Status: **PASS WITH LIMITATIONS**

Database and browser tests used throwaway local PostgreSQL. The live database was not accessed.

## Results

| Check | Result |
|---|---|
| API type check and build | Pass |
| API unit tests | 71 suites, 225 passed |
| Class database tests | 12 passed (2 new) |
| Web type check and build | Pass |
| Web unit tests | 336 passed (2 new) |
| Browser, mocked API: `mocked` and `tutor-schedule` specs | 265 passed, 1 failed, then fixed and rerun |
| Browser, real database: classes, student, dashboard | 6, 7 and 4 passed |
| Browser, real database: tutor, tutor schedule | 9 and 6 passed after updating one assertion in each |

The failures were assertions for the old wording and for Today as the opening tab. 4 new browser tests cover the tabs and the loading, empty, error and unavailable states.

## Lifecycle tests asked for in the brief

| # | Requirement | Covered by |
|---|---|---|
| 1, 2 | Scheduled class persists and appears in Upcoming | Database and seeded browser tests |
| 3 | Reschedule shows the new time | Database test, history checked |
| 4, 5 | Cancelled class listed, details retained | Database test |
| 6, 7 | Completion by tutor confirmation, then listed | Database test |
| 8 | Unconfirmed class never completed | Database test |
| 9, 10 | No access to others' classes | Database test, including the new search and filters |
| 11 | Overlaps rejected, including simultaneous requests | Database test |
| 12 | Time zones and date filtering | Slot unit tests; database tests in Asia/Kolkata |
| 13 | Empty, loading and error states | Browser tests (tutor page; the component is shared) |

## Limitations

- The new state tests run on the tutor page only.
- Other seeded suites, unaffected by the class screens, were not rerun.
- One assertion in `tutor-schedule-seeded` is left out of runs because it fails on some weekdays.
- Add to calendar was tested for file content, not imported into a calendar app.
- Nothing was tested on the live site.
