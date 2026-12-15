# EDU-COURSE-004 — Regression Results

Environment: throwaway PostgreSQL 17 on `127.0.0.1:54329` (database `course004`, 35 migrations, 261 tables), rebuilt fresh before the final full run. No production database or credentials. Logs are in `docs/evidence/EDU-COURSE-004/`.

| Check | Command (from) | Result |
|---|---|---|
| API type-check | `tsc --noEmit` (`services/api`) | PASS |
| API production build | `npm run build` | PASS |
| API unit tests, new | `jest src/modules/course-ai` | PASS, 36 tests |
| API real-DB tests, new | `course-ai.db.spec.ts` | PASS, 25 tests, 42 logged requests, 0 FAIL |
| **API full suite, serial** | `jest --runInBand` on a fresh DB | **PASS: 100 suites, 530 tests** (`jest-full.log`) |
| Web type-check | `tsc --noEmit` (`apps/web`) | PASS |
| Web Vitest | `vitest run` | PASS: 31 files, 400 tests; 1 file / 2 tests skipped as before (`web-vitest.log`) |
| Web production build | `npm run build` | PASS |
| Playwright, mocked: AI states + existing builder | `course-ai-states` + `tutor-course-builder` | PASS, 14/14 |
| Playwright, real API + simulated provider | `course-ai-real` (`E2E_REAL_API=1`) | PASS, 2/2 |
| Full mocked Playwright suite | | **NOT RUN** (EDU-ASSIGN-002 recorded 11 stale failures in it; not re-run here) |
| `*-seeded` and `real-api` Playwright specs | | **NOT RUN** (their seed scripts are not in the repo) |

## Notes

1. **Parallel runs of the full API suite fail; serial runs pass.** With default workers, and again with `--maxWorkers=2`, 9–13 DB suites failed (the logged cause was `Timed out fetching a new connection`) against the single shared embedded PostgreSQL. Several of these suites also assume an otherwise empty database. The same code passed all 100 suites when run serially on a fresh database. I did not isolate the exact cause of the parallel failures and did not change any test to hide it. If CI runs DB specs in parallel it needs a database per worker or `--runInBand`.
2. **Existing course tests unaffected.** The EDU-COURSE-003 lifecycle spec (25 tests), course-management, course-visibility and course-discovery specs all pass in the serial run with the AI module present.
3. **Tracked evidence images.** Running the existing builder spec regenerated three tracked screenshots in `docs/evidence/EDU-COURSE-002/`; they were restored with `git checkout` on those three paths only.
4. **Servers.** API, web server and PostgreSQL started for these runs were stopped by process id/tree; ports 3000, 3001 and 54329 are free.
