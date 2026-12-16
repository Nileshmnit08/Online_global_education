# EDU-TUTOR-PROFILE-007 — Regression results

| Check | Result |
|---|---|
| API `tsc --noEmit` | PASS |
| API `nest build` | PASS |
| API full jest, `--runInBand`, fresh migrated DB (`TEST_DATABASE_URL` localhost) | **PASS — 102 suites, 578 tests** (includes the new tutor-expertise suite) |
| Web `tsc --noEmit` | PASS |
| Web Vitest | PASS — 414 passed, 2 skipped |
| Web `npm run build` | PASS |
| Real-API Playwright expertise spec | PASS 5/5 |
| Full mocked Playwright suite | NOT RUN this sprint (it regenerates tracked screenshots). No existing test referenced the removed "not offered on this page" text. |

Earlier note: the unrelated mocked `dashboard.spec.ts` "quick links" failure seen during BUG-007 is unexplained and untouched.
