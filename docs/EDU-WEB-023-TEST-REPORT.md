# EDU-WEB-023 Notifications & Communication Center: Test Report

All database tests ran on a throwaway PostgreSQL built from `infra/database/migrations`, including 0032. No accounts or data were created on the live database.

## Results

| Check | Command | Result |
|---|---|---|
| API type check | `npx tsc --noEmit -p tsconfig.json` | Pass |
| API build | `npm run build` | Pass |
| API tests | `npx jest` | 70 suites passed, 6 skipped; 216 tests passed, 43 skipped (database tests) |
| API database tests | `npx jest db.spec --runInBand` | 6 suites, 43 passed |
| Prisma schema | `npx prisma validate` | Valid |
| Web type check | `npx tsc --noEmit -p tsconfig.json` | Pass |
| Web unit tests | `npx vitest run` | 23 files, 312 passed |
| Web build | `npm run build` | Pass |
| Browser, no database | `npx playwright test` (all non-seeded specs) | 476 passed, 1 failed, 4 skipped; the failure was fixed and its spec rerun, 30 of 30 |
| Browser, database-backed | 22 suites, each on a fresh database | 147 passed |

The last change (refusing a blank title when editing) was followed by an API build, the notification and release-gate API tests (5 passed) and `communications-seeded` (8 of 8). The other results above come from before it.

One assertion in `tutor-schedule-seeded` ("this week has no Monday yet") is left out of a temporary copy by the test runner, as in earlier sprints.

## New tests

- `communications.db.spec.ts` (6): derived notices and no unreleased results; announcement authorization; scheduling, edit and cancel; preferences and pagination; participant-only conversations; tutor contacts.
- `communications-seeded.spec.ts` (8): the security cases, then tutor, student and administrator screens at desktop and mobile widths.
- `apps/web/tests/communications.test.ts` (5): tabs, onward links, announcement states.

Screenshots: `docs/frontend/screenshots/edu-web-023-*`.

## Changes to existing tests

These follow intentional behaviour changes. None was removed or skipped.

| File | Change |
|---|---|
| `mocked.spec.ts` | Default data for the new pages; preference channel is `IN_APP` with a new label |
| `tutor-account.spec.ts` | Same channel and label; new wording of the email sentence |
| `tutor-account-seeded.spec.ts` | Same channel and label |
| `account-seeded.spec.ts` | Same channel and label; the notification test now expects 8 notices (1 stored, 7 derived) and checks the derived kinds |
| `student-seeded.spec.ts` | Unread count 8 instead of 1 |
| `notifications.integration.spec.ts`, `edu024-phase4-e2e.spec.ts` | New providers only; assertions unchanged |

`docs/api/edu024-phase4-openapi.json` is rewritten by the release-gate test and was restored afterwards.

## Not tested

- Email and push delivery (not connected).
- Behaviour against the live database and the deployed site.
- Load or performance.
