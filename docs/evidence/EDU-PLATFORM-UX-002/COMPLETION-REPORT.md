# EDU-PLATFORM-UX-002 — Completion Report

**Status: PASS WITH LIMITATIONS.** Not committed, pushed, merged, migrated or deployed. Stopped after this sprint.

## Start state
Branch `main`, HEAD `547b9f6`; 91 pre-existing dirty entries preserved. End state: 102 entries = 91 + 8 modified source/test files + 3 new test files. (Four PNGs rewritten by a regression spec run were restored with `git checkout -- <those four files>`.)

## Root causes
Server-gated logout with 25 s timeout, no single-flight, stale refresh/in-flight requests able to undo sign-out, other tabs unaware, `?next=` after explicit logout, 5 serial DB statements. See ROOT-CAUSE-REPORT.md.

## Changes
Files listed in IMPLEMENTATION-REPORT.md. API/DB behaviour: logout now runs revoke + audit as one atomic statement (5 → 2 statements per request incl. guard). No schema, migration, queue, Redis, JWT or session-architecture change; `logout-all` unchanged.

## Tests (exact)
- Web vitest 611 passed / 2 skipped (11 new). Web tsc, API tsc, web build: PASS.
- API identity jest: 20 passed / 19 skipped; DB specs on throwaway PG: logout 5/5, auth-context and session-refresh PASS.
- Playwright `logout-ux002.spec.ts`: 18/18 (Student, Tutor, Parent, Admin × 4 scenarios, cross-tab, refresh race).
- Real browser + real API + throwaway PG, all four portals: 1 logout request, session revoked, LOGOUT event 1, cookie removed, refresh after logout 401, direct protected route → login, bystander session untouched.
- Regression: pre-existing unrelated failures listed in REGRESSION-REPORT.md (5 stale-locator in mocked.spec, 3 tutor-students text assertions).

## Measurements
DB statements 5 → 2. Local API time showed no improvement (24.4 → 38.9 ms median, noise). Click → login 77–127 ms locally. No production/latency-over-distance measurement.

## Security / revocation evidence
SECURITY-TEST-REPORT.md. No tokens in API or DB logs.

## Four portals
Student PASS, Tutor PASS, Parent PASS, Admin PASS (mocked ×4 scenarios and real API; admin identity was a throwaway account given SUPER_ADMIN in the throwaway DB).

## Limitations / blockers
- If the revoke request never reaches the server, the server session remains until expiry; UI reports `unconfirmed`.
- Latency benefit of fewer statements (L6 distance) unmeasured; L6 itself untouched.
- Heap/listener leak profile not taken; full `mocked.spec.ts` not run to completion; seeded specs of other features not run.
- Cross-tab sign-out relies on the `storage` event (same browser profile).
- Settings "sign out everywhere" unchanged (still waits for the API).

## Deferred
Signing out everywhere on the same fast path; moving the DB/API closer (infra); any dark-theme/settings work (UX-003) and the security programme — not started.

## Cleanup
Stopped: web server, API, both throwaway PostgreSQL instances (no listeners on 3001/3004/55441/55442). Reports are in this folder.

Awaiting explicit owner approval before any commit, push, merge, migration, deployment or next sprint.
