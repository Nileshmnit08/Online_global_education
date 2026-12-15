# EDU-WEB-020 Test Report

**Status: PASS WITH LIMITATIONS** (14 December 2026). All tests ran on throwaway local PostgreSQL built from the repository's migrations, including 0030 and 0031. The live database and site were not touched.

## Results

| Check | Command | Result |
|---|---|---|
| API type check, build, schema | `npx tsc --noEmit`, `npm run build`, `npx prisma validate` | Pass |
| API tests | `npx jest` in `services/api` | 202 passed; 23 database tests skipped here and run below |
| Database tests | `npx jest db.spec --runInBand` with `TEST_DATABASE_URL` | 23 of 23 passed (15 for certificates) |
| Web type check, unit tests, build | `npx tsc --noEmit`, `npx vitest run`, `npm run build` | Pass; 304 passed |
| Mocked browser suite | `npx playwright test` | 477 passed; 127 skipped (database-backed suites and registration) |
| 19 database-backed browser suites | each against a fresh database | All passed except one lesson player test, explained below; re-run passed |
| Certificates, database-backed | `e2e/certificates-seeded.spec.ts` | 6 of 6 |
| Certificates, failure states | `e2e/certificates.spec.ts` | 5 of 5 |
| Lesson player, database-backed | `e2e/lesson-player-seeded.spec.ts` | 7 of 7 |

The last edit (accessible names on the two admin filters) came after the mocked run; the certificate suites were re-run after it.

## Failures found during the sprint, and what was done

| Failure | Cause | Action |
|---|---|---|
| Lesson player video test: 20 of 48 watched seconds | The test played at 4× speed; watch time is now credited no faster than real time | **Intended behaviour change.** The test now plays at normal speed, and the lesson page says faster playback does not count |
| Two API watch-time tests | They claimed minutes of watching instantly | Updated to simulate elapsed time; one test added for the new limit |
| Admin course filter not found by name | The dropdown's accessible name included its options | Fixed in the page |
| `pdfkit` 0.21 would not load | It requires an ES-module-only package | Pinned to 0.17 |

## Required cases

| Case | Evidence |
|---|---|
| Eligible student receives a certificate | Database and browser |
| Incomplete course refused | Database (lessons, enrolment) and browser |
| Pending assignment refused | Database: no evaluation, and unreleased evaluation |
| Failed examination refused | Database |
| Held or unreleased result refused | Database |
| No duplicates | Database: five simultaneous claims, one certificate; constraint tested directly |
| Another student's certificate refused | Database and browser (404) |
| PDF contains the stored details | Unit and browser (text decoded from the file); viewed by eye |
| Valid certificate verifies | Database and browser |
| Revoked certificate shows invalid | Database and browser |
| Unauthorized revocation refused | Browser: 403 for a student, 401 without a token |
| Admin management | Database and browser |
| Dashboard and course completion unaffected | Full regression; completion now needs real watch time |
| Mobile and desktop layouts | Screenshots at 1440 and 390 px with a no-sideways-scroll check |

## Not tested

- The live database and site. **Whether migration 0030 is applied there is unknown:** a read-only check was not permitted from this session. The two queries to run are in the [EDU-WEB-019 audit report](EDU-WEB-019-AUDIT-REPORT.md).
- PDF generation on Vercel.
- The verification rate limit under load.
- The database tests do not run in CI, which provides no database.
