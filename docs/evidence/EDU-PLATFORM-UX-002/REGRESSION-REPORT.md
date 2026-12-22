# Regression

| Check | Result |
|---|---|
| `tsc --noEmit` (web) | PASS |
| `tsc --noEmit -p tsconfig.build.json` (API) | PASS |
| `npm run build` (web, default config) | PASS |
| Web vitest | PASS: 611 passed, 2 skipped (baseline 600; +11 new) |
| API jest `src/modules/identity` (no DB) | PASS: 6 suites, 20 passed, 19 skipped (DB suites) |
| API DB specs on throwaway PG: `logout.db`, `auth-context.db`, `session-refresh.db` | PASS (session-refresh needed `seed-rbac-roles.sql` on the throwaway DB; not a regression) |
| New Playwright `logout-ux002.spec.ts` | PASS 18/18 |
| `mocked.spec.ts` auth-related subset (route protection, login form, session expiry, role protection, account) | 45 passed, 5 failed |
| `parent-dashboard`, `parent-dashboard-panels`, `tutor-students` specs | 86 passed, 3 failed, 1 skipped |

Failures, all unrelated to sign-out and not touched:
- 4× "role navigation › every X sidebar entry opens" and 1× "a session that expires while on the dashboard returns to login": locators use `X navigation` but the nav is labelled `X Main` (stale since commit 91605b6; known). The same file's other session-expiry tests pass.
- 3× `tutor-students.spec.ts`: text assertions on the students page (not modified here). Not compared to a clean baseline by re-running; judged unrelated because no touched file renders that page.
No test was weakened or deleted. The full `mocked.spec.ts` was not completed in one run (aborted after >20 min); the subset above was run instead. Seeded/real-data specs for other features were not run (NOT TESTED).
