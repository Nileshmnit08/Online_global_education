# EDU-COURSE-005 – Regression results

| Check | Result |
|---|---|
| API `tsc --noEmit` / `npm run build` | PASS |
| API jest, `--runInBand`, fresh DB | **101 suites, 559 tests, all pass** (`docs/evidence/EDU-COURSE-005/jest-full-serial.log`) |
| New `course-content.db.spec.ts` | 29/29 |
| Web `tsc --noEmit` | clean (also fixed a type error in `e2e/course-ai-states.spec.ts` from the previous sprint) |
| Web Vitest | 32 files, 406 passed, 2 skipped |
| Web `npm run build` | PASS |
| Playwright real-API | 6/6 |
| Full mocked Playwright suite | **NOT RUN** this sprint (it regenerates tracked screenshots); only one text assertion in `tutor-services.spec.ts` was updated for the renamed button |

Intentional behaviour changes: a second open draft is now 409; publishing archives the previously published version; block types limited to the DB's 10; lesson/module insert at an occupied position inserts and renumbers instead of failing. Existing suites passed unchanged except one `RICH_TEXT` → `TEXT` fixture in `learning-content.service.spec.ts`.

Jest must run serially on the shared embedded PostgreSQL (parallel runs time out the connection pool).
