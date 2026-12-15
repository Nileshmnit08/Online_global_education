# EDU-WEB-035 — Tests

All runs local, against throwaway PostgreSQL built from `infra/database/migrations`. No production system was used.

| Run | Result |
| --- | --- |
| API type check and build | Pass |
| API tests with database specs (`jest --runInBand`) | 89 suites, 359 tests passed |
| New database spec `parent-assignments.db.spec.ts` | 10 passed (included above) |
| Web type check and build | Pass |
| Web unit tests | 340 passed, 2 skipped (opt-in live check) |
| New browser suite `parent-assignments-seeded.spec.ts` (real built API) | 6 passed |
| Mocked browser suite | 230 passed |
| Seeded regression: student, tutor grading, dashboard, real API | 7, 9, 4, 7 passed |

`apps/public-web` has no installed dependencies, so it was type-checked only through the web app, which imports the changed component.

## Required scenarios

| Scenario | Covered by |
| --- | --- |
| One child, several children, child filter, counts | database spec, browser suite |
| No children | database spec, mocked suite |
| Child with no assignments | database spec, browser suite |
| Pending, submitted, released grade, unreleased grade, overdue, late, returned | database spec |
| Unauthenticated, unrelated child, missing permission, no modification | database spec |
| Loading and error states | mocked suite |
| Phone width | browser suite |
| Student assignments, grading, parent dashboard | existing and seeded suites |

## Changes to existing tests

The old parent assertions in the assignments unit, integration and end-to-end specs now use the new endpoint and service. The file-security spec drops a constructor argument that no longer exists.

## Notes

- The new browser suite changes links and permissions, so it is skipped unless `E2E_PARENT_ASSIGNMENTS` is set. Run it on a freshly seeded database.
- The shared seed script reports a duplicate-submission error when run after the student seed; the data it wants is already present.
- "PRIVATE-B" titles in the screenshots are the second test student's records, visible because the test links and shares that child.
