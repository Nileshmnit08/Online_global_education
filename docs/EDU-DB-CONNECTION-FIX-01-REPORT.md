# EDU-DB-CONNECTION-FIX-01 — Prisma P1000 on the Supabase Pooler

**Project:** Online Global Education
**Date:** 2026-12-17
**Status:** **DIAGNOSED / FIX READY / LIVE CONNECTION BLOCKED** — the password stored in `services/api/.env` is rejected by the database. Only the owner can supply the correct one (hidden terminal input, never in chat).

No password, user, project ref, host or connection string appears in this report or in any diagnostic output.

---

## 1. Result summary

| Acceptance criterion | Result | Evidence |
| --- | --- | --- |
| Prisma connects successfully | **BLOCKED** | `P1000` reproduced. The pooler answers `28P01 password authentication failed`, so the stored password is wrong or stale. |
| `SELECT 1` succeeds | **BLOCKED** | Same cause. Failed through Prisma and through a raw `node-postgres` login, on ports 6543 and 5432. |
| Existing Prisma migrations unchanged | **PASS** | `git status` shows no change under `services/api/prisma` (other than the already-pending `seed-rbac-roles.sql`) or `infra/database`. `schema.prisma` untouched. |
| Admin bootstrap reaches its DB transaction without creating an account | **BLOCKED** | Cannot reach the database. Not run, to avoid any chance of creating an account. It also needs an interactive TTY, which this session lacks. |
| Existing build passes | **PASS** | `npm run build` (`prisma generate && nest build`) exit 0. |
| Existing focused tests pass | **PASS** | Full API suite: 92 suites / 365 tests passed, 31 suites skipped (need a throwaway DB). Includes `bootstrap-admin.spec`, `database/tests`, and the new `db-connection.spec`. |
| No secrets printed, `.env` not committed, DB not modified | **PASS** | `.env` is git-ignored (`.gitignore:17`) and its modified time is unchanged. Only `SELECT 1` was ever sent, and only after a successful login would it have run (it never did). |

---

## 2. Task-by-task findings

**1. `DATABASE_URL` loading and Prisma configuration — PASS (correct).** `schema.prisma` reads `env("DATABASE_URL")`. There is no `prisma.config.*`. The CLIs (`bootstrap-admin`, `reset-admin-password`) load `services/api/.env` through `ConfigModule.forRoot` and use the shared `PrismaService`. There is a single `DATABASE_URL` line (line 8) and no `DIRECT_URL`.

**2. Pooler username format — PASS.** The user has the required Supabase pooler form `postgres.<20-character project ref>`. The pooler resolved that tenant: a wrong ref or region would have returned `Tenant or user not found`, not `password authentication failed`. So the ref, region (`ap-northeast-1`) and user form are correct.

**3. Password URL-encoding — PASS (not the cause).** The password contains one URL-reserved character and it is correctly percent-encoded. It round-trips exactly (`encodeURIComponent(decode(x)) === x`), is not double-encoded, and has no whitespace or non-ASCII characters. Prisma and `node-postgres` decode it identically.

**4. Environment file location — PASS.** `services/api/.env` is the only `.env` in the repo (besides `.env.example` files) and is the one Prisma, dotenv and Nest read from that working directory. No BOM, no CRLF problem, no inline comment. The value is wrapped in double quotes, which dotenv strips correctly.

**5. Conflicting `DATABASE_URL` — PASS (none).** No `DATABASE_URL`, `DIRECT_URL`, `PG*` or `POSTGRES*` variable is set in the process, user or machine environment, so nothing shadows the file.

**6. Safe connection test — FAIL (root cause found).** One login per port, no queries beyond `SELECT 1`:

| Port | Mode | Result |
| --- | --- | --- |
| 6543 (as configured) | transaction pooler | `28P01` password authentication failed |
| 5432 | session pooler | `28P01` password authentication failed |

The same credentials fail identically on both ports, so the port, pooler mode and `pgbouncer=true` flag are not the problem.

**7. Prisma confirmation — BLOCKED** until the password is corrected (see section 4).

**8. Secrets — PASS.** All probes print only structure, SQLSTATE and error class. Values are redacted before display.

---

## 3. Root cause

The password in `DATABASE_URL` no longer matches the Supabase database password for the `postgres` role. `.env` was last written 2026-12-11, so the password has most likely been reset or mistyped since. This is a credentials problem only: the configuration, user format, host, region, port and encoding are all correct. No code or schema change can fix it.

A note on terminology: in Supabase, port **5432** on the pooler host is the *session* pooler and port **6543** is the *transaction* pooler. The task text pairs "Session Pooler" with 6543. Either port works for this repo (the bootstrap does everything inside a single transaction), and keeping 6543 with `pgbouncer=true` is the right setting for the running API.

---

## 4. Fix (needs the owner's terminal — one step)

**Before resetting anything:** if the deployed API (Vercel) is currently working, its `DATABASE_URL` holds a working password. Copy that one rather than resetting the database password in Supabase, because a reset would break the live site until Vercel is updated too.

Then, in your own terminal (the password is typed hidden and never shown):

```powershell
Set-Location services\api
node scripts\db-connection.js set-password   # hidden prompt, percent-encodes, tests SELECT 1, then updates .env
node scripts\db-connection.js check          # read-only confirmation
```

`set-password` only rewrites `.env` **after** `SELECT 1` succeeds with the new password; if the test fails it leaves `.env` untouched. It changes nothing in the database.

Then continue the EDU-ADMIN-001A runbook: apply `prisma/seed-rbac-roles.sql`, then `npm run admin:bootstrap`.

---

## 5. Files changed

| File | Change |
| --- | --- |
| `services/api/scripts/db-connection.js` | New. `check` (read-only, redacted) and `set-password` (hidden input, verified before write). |
| `services/api/src/cli/tests/db-connection.spec.ts` | New. 7 unit tests, fake credentials, no database. |
| `services/api/src/modules/notifications/notifications.module.ts` | One-line fix, see below. |
| `docs/EDU-DB-CONNECTION-FIX-01-REPORT.md` | This report. |

Not changed: `.env`, Prisma schema, migrations, database contents.

### Unrelated defect found and fixed

`AppModule` did not boot at HEAD: Nest threw `can't resolve dependencies of AdminCommunicationsService … NotificationMonitorService`, because `NotificationsModule` provided that service but did not export it (introduced in `bf17ab2`). This failed `database/tests/database.module.spec.ts` and would also stop the API from starting. Adding `NotificationMonitorService` to the module's `exports` fixes it; `AppModule` now boots and the full suite passes. It is a one-line change and easy to revert if you would rather handle it separately.

---

## 6. Not tested

- Any real connection to the Supabase database (blocked by the password).
- `admin:bootstrap` end to end and the live `*.db.spec.ts` suites (need a working connection / local throwaway DB).
- `set-password` interactively (needs a TTY; its pure logic and the non-TTY refusal are tested).
