# EDU-WEB-027 Super Admin Provisioning and User Management: Test Report

Date: 14 December 2026. All tests ran on this machine against mocks or throwaway local PostgreSQL. No account was created on the live system, and the bootstrap command was never pointed at it.

## Results

Run on one build holding 025, 026, 027 and the course visibility hotfix.

| Check | Result |
|---|---|
| API tests (database specs excluded) | 71 suites, 225 passed |
| Database tests | 10 suites, 71 passed |
| Type checks and production builds, API and web | no errors |
| Web unit tests | 26 files, 328 passed |
| Browser tests with a mocked API | 227 passed (`mocked.spec`), 275 passed and 4 skipped (other files) |
| Browser tests against a real API | 25 suites, 158 passed |

## This sprint's tests

| File | Covers |
|---|---|
| `account-admin.db.spec.ts` | Whole application on the real schema: first Super Admin, invitation, sign-in, role changes, reset, deactivation, the brief's security tests |
| `tests/accounts.test.ts` | Which actions each administrator is offered |
| `admin-accounts.spec.ts` | 8 browser tests with a mocked API |
| `admin-accounts-seeded.spec.ts` | 2 browser tests against the real API |

## Super Admin provisioning, run with the real command

`dist/cli/bootstrap-admin.js` (what `npm run admin:bootstrap` runs) against a new local database:

| Step | Result |
|---|---|
| First run | Account created and verified |
| Second run | Refused: an administrator already exists |
| Password in the command output | No |
| Sign in with the new account | 200, role `SUPER_ADMIN` |
| `GET /api/v1/admin/users` | 200 |

## Fixed during verification

One mocked browser test expected the server's internal error text on screen. The screen shows a general message by design, so the test now asserts that. Application code was not changed.

## Not tested

- Email delivery: only the mock adapter exists, so no invitation or reset reaches anyone.
- Nothing against the hosted database or deployment.
- The live settings for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` were not checked (security report, F5).

Screenshots: `docs/frontend/screenshots/edu-web-027-*`.

## Commit

Local commit `62e5446` on `main`, not pushed. At that commit alone: API and web type checks, API tests and web unit tests passed.
