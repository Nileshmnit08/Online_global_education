# EDU-WEB-036 — Parent Live Classes: tests

Date: 2026-12-15. All tests used throwaway local PostgreSQL built from the migrations, or a mocked API.
No hosted database was touched.

## Results

| Check | Result |
| --- | --- |
| API type check and build | Passed |
| New database spec `parent-classes.db.spec.ts` | 12/12 |
| Full API suite, with database | 90 suites, 370 tests passed (see note 1) |
| Web type check and build | Passed |
| Web unit tests | 345 passed, 2 skipped |
| Mocked browser suites | 347 passed |
| `parent-classes-seeded` (real API) | 5/5 |
| `classes-seeded` (student, tutor, admin) | 6/6 (see note 2) |
| `parent-assignments-seeded` | 6/6 |
| `real-api` | 7/7 |
| `dashboard-seeded` | 4/4 |

1. The full run came before the class description was removed from the response and before the
   one-child test was added. The class, parent-monitoring, parent-assignment and parent-class suites
   were run again after the removal (6 suites, 47 tests), and the parent-class spec after the new test.
2. The first run failed one test because I had started it while the mocked run was still going, on the
   same web server. Run alone it passed, as did the mocked suites.

Not run: `public-web` type check (no `node_modules`; nothing there changed for this sprint).

## Required cases

| Case | Where |
| --- | --- |
| One child / several / none | Database spec |
| Cannot see unrelated students | Database spec (403 and 404) |
| Unauthenticated refused | Database and browser specs |
| Child filter, single and multiple | Database, unit and browser specs |
| Status accuracy | Database spec |
| Cancelled never upcoming | Database and browser specs |
| Completed in history | Database spec |
| No join credentials | Payload scan, API and browser |
| Student and tutor workflows still work | Database spec, `classes-seeded` |
| Loading, empty, not shared, unavailable, error | Mocked browser tests |

## API results (database spec)

| Request | Result |
| --- | --- |
| List, parent of three children | Their 6 classes; another student's class absent |
| `tab=upcoming` / `completed` / `cancelled` | 3 / 1 / 1, no overlap |
| `studentId` of an unlinked student | 403 |
| Another family's class ID under own child | 404 |
| Signed out | 401 |
| Student or tutor on parent routes | 403 |
| After `VIEW_ENROLMENT` is withdrawn | Empty list; summary says not shared |
| After the link is revoked | Class gone; detail 403 |

## Screenshots

`docs/frontend/screenshots/`: `edu-web-036-upcoming.png`, `edu-web-036-details.png`,
`edu-web-036-dashboard.png`, `edu-web-036-mobile.png`.
