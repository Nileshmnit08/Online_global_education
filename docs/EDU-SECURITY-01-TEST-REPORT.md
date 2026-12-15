# EDU-SECURITY-01 Test Report

**Status: PASS WITH LIMITATIONS** (13 December 2026)

All tests ran on throwaway local PostgreSQL built from the repository's migrations. Nothing was written to the live database, committed, pushed or deployed.

## Results

| Check | Result |
|---|---|
| Access probe, old build | 15 pass, **8 fail** (the defects) |
| Access probe, fixed build | 23 of 23 pass |
| File security probe, fixed build | 28 of 28 pass |
| New real-database tests (`tutor-access.db.spec.ts`) | 5 of 5 pass |
| All API tests | 66 suites, 177 tests pass; 5 database tests skipped here and run above |
| API type check and build | Pass |
| Mocked browser suite | 467 pass, 117 skipped (database specs) |
| 17 database browser suites, including the EDU-WEB-018 lesson player | 113 of 113 pass |

One assertion in the tutor schedule suite cannot hold on a Sunday, the day of this run; it was left out of a temporary copy.

During development one password-recovery test failed once while the browser regression was running on the same machine. It passed alone and in the final full run; no identity code changed.

## Required cases

| Case | Evidence |
|---|---|
| Tutor of course A reads course A submissions | List, detail, download: 200 |
| Tutor of course A tries course B | List, detail, download, grade, return, assignment: all 403 |
| Tutor in a course A group tries course B | All 403 (all 200/201 before) |
| Unauthorized tutor downloads a file | 403, including after trying to attach it (404) |
| Authorized tutor reads permitted submissions | 200, by each of the three kinds of link |
| Student reads another student's file | 403 |
| Student attaches another student's file | 404, nothing written |
| Unattached file | 403 |
| Completion without a stored object | 409 |
| Default signing secret | Removed; test confirms links are not signed with it |
| Student reads own file | 200 |
| Unauthenticated access | 401 |

## Running the database test

```
TEST_DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> npx jest tutor-access.db
```

It needs a local database with the migrations applied and refuses any other host. **Without the variable it is skipped**, so CI does not run it until CI provides one.

## Limitations

1. **Courses tutors assigned to themselves earlier still grant access** until reviewed (query in the implementation report).
2. Nothing is deployed; the running site is unchanged.
3. Production data and configuration were not inspected, so it is unknown whether any group instructor relies on a group without a course.
4. Tutor upload completion still trusts the browser for the tutor's own files (not tested).
5. Quiz and examination creation is not limited to a tutor's courses (from code, not tested).
6. Real file upload and storage remain unavailable.
