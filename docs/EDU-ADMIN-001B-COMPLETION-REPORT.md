# EDU-ADMIN-001B — First Admin Provisioning: Completion Report

**Project:** Online Global Education
**Date:** 2026-12-17
**Admin email:** `globalonline08@gmail.com`
**Status:** **NOT COMPLETE — BLOCKED on B1 only.** No account was created and no login was tested. B2 (deployed API crash) was fixed and deployed after the owner authorized it (commit `08ec35a`); the API is healthy again. Only the database password on this machine (B1) remains.

No password, user, project ref, host or full connection string appears in this report.

---

## 1. Blockers

| # | Blocker | Owner action |
| --- | --- | --- |
| B1 | **Database credentials.** `services/api/.env` was not changed since 2026-12-11 and its password is still rejected by the pooler (`28P01 password authentication failed`, ports 6543 and 5432). One earlier Prisma run showed `P1001`, which was transient (DNS and TCP to both ports succeed; the raw login returns `28P01`). The rotated credentials have not reached this machine. This session has no terminal for hidden input, and credentials must not be typed in chat. | Run `node scripts\db-connection.js set-password` in your own terminal (section 3). |
| B2 | **RESOLVED 2026-12-17 (commit `08ec35a`, pushed to `main`, auto-deployed by Vercel).** After the push the API returned 200 within about 90 seconds: `GET /api/v1/health` → `database: { configured: true, connected: true }`, through both the API project and the web proxy. This confirms the wiring bug was the cause, and that the **Vercel `DATABASE_URL` holds a working password** (only the local `.env` is stale). Original finding: **The deployed API was down.** `GET /api/v1/health` on the API project returns `500 FUNCTION_INVOCATION_FAILED`, and so do the web proxy `/api/v1/health` and `/api/v1/courses/catalogue`. The web page `/admin/login` itself returns 200. The function crashes before serving any request. The most likely cause is the boot-time Nest wiring error in commit `bf17ab2` (already on `origin/main`): `NotificationsModule` does not export `NotificationMonitorService`, so `AppModule` cannot start. The one-line fix exists locally (uncommitted) and is verified to make `AppModule` boot. I cannot read Vercel logs (no Vercel CLI or link on this machine), so this cause is strong but **not proven**; an expired or rotated `DATABASE_URL` on Vercel is the other candidate. | Authorize commit, push and deploy of the one-line fix (needs your separate approval), and check the Vercel function log. |

Login against the deployed site can succeed once B1 is cleared and the account is provisioned.

---

## 2. Test matrix

| Area | Test | Result | Evidence / note |
| --- | --- | --- | --- |
| 1. DB access | Inspect `services/api/.env` (structure only) | **PASS** | One `DATABASE_URL`; pooler host, region `ap-northeast-1`, user form `postgres.<ref>`, port 6543, `pgbouncer=true`, valid encoding. |
| | Pooler configuration | **PASS** | Port 6543 is the *transaction* pooler (5432 is *session*). Both are accepted by the bootstrap (single transaction, advisory lock). Keep 6543 + `pgbouncer=true` for the running API. |
| | Resolve P1000 | **BLOCKED** | B1. Helper `db-connection.js set-password` is ready; needs the owner's hidden input. |
| | Credentials never displayed | **PASS** | All probes print structure and SQLSTATE only. |
| 2. Provisioning | Account created / activated for the email | **BLOCKED** | B1. Not run, so no account was created. |
| | Pre-check for an existing account with this email | **BLOCKED** | B1. Query ready in section 4 (step 1). |
| | Argon2id hashing | **PASS** | `bootstrap-admin.spec` (existing unit tests, part of the 92 passing suites). |
| | `PLATFORM_ADMIN` assigned, never `SUPER_ADMIN` | **PASS (code) / BLOCKED (live)** | Unit-tested; live check query in section 4. |
| | Account status ACTIVE | **PASS (code) / BLOCKED (live)** | `bootstrapAdmin` sets `ACTIVE` and verifies the password after writing. |
| 3. DB config | RBAC seed reviewed | **PASS** | `seed-rbac-roles.sql` is idempotent. Every column it uses exists in migrations `0001` + `0006`, and the `UNIQUE` constraints behind `ON CONFLICT` exist. |
| | 20 permissions match the bootstrap's required list | **PASS** | Compared programmatically: 20 required, 20 seeded, 0 missing, 0 extra. None of `role.manage`, `settings.manage`, `audit.view`, `payment.view`, `student.create`. |
| | Seed executed on the live database | **BLOCKED** | B1. |
| | Live role-permission mappings, FKs, integrity | **BLOCKED** | B1. Queries in section 4. |
| | One-time bootstrap protection | **PASS (code) / BLOCKED (live)** | Advisory lock, refuses when any `PLATFORM_ADMIN` or `SUPER_ADMIN` exists, refuses an existing email; unit-tested. |
| 4. Login | Valid login at `/admin/login` | **BLOCKED** | B1 (B2 now resolved). |
| | Invalid password | **NOT TESTED** | Needs the account. Run once only: 5 failures lock the account (`429`). |
| | Admin dashboard loads | **BLOCKED** | B1 (B2 now resolved). |
| | Admin API authorization | **BLOCKED** | B1 (B2 now resolved). |
| | Session refresh and logout | **BLOCKED** | B1 (B2 now resolved). In-memory integration suites cover refresh rotation and logout (PASS locally). |
| | Unauthorized student access | **NOT TESTED** live | Accounts must not be created on live Supabase. Covered locally by `admin-rbac.integration.spec.ts` (PASS). Test live only with a student account you already have. |
| | Permission enforcement | **NOT TESTED** live | Covered locally (PASS). |
| | Frontend and API share one database and compatible auth | **NOT TESTED** | The API was down (B2, now fixed): web proxy and API health both return 200 with the database connected, so the deployed API does reach a live database. Remaining: confirm it is the same database you seed (the SQL editor shows the project). The web app proxies `/api/v1` to `API_URL` (build-time; defaults to the API project). The older `api-brown-seven-35` deployment no longer exists (`DEPLOYMENT_NOT_FOUND`), so a web build without `API_URL` would also fail. Needs `API_URL`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `COOKIE_SECURE` checked in the Vercel dashboard. |
| Build / tests | API build and full unit suite | **PASS** | `npm run build` exit 0; 92 suites passed, 365 tests passed, 31 skipped (need a throwaway DB). |

### Completion criteria

| # | Criterion | Status |
| --- | --- | --- |
| 1 | The user record exists in the database | **NOT MET** |
| 2 | The `PLATFORM_ADMIN` assignment exists | **NOT MET** |
| 3 | Required permissions are assigned | **NOT MET** |
| 4 | Login succeeds against the deployed application | **NOT MET** |
| 5 | Admin dashboard loads | **NOT MET** |

---

## 3. Runbook once B1 is cleared (owner terminal, `services\api`)

```powershell
node scripts\db-connection.js set-password   # hidden prompt; verifies SELECT 1 before writing .env
node scripts\db-connection.js check         # expect: SELECT 1: PASS
```

Then in the **Supabase SQL editor** (no database password needed): run the pre-check (step 1 below), then paste `services/api/prisma/seed-rbac-roles.sql`, then run verification step 2.

```powershell
npm.cmd run build
npm.cmd run admin:bootstrap                  # email: globalonline08@gmail.com ; password typed hidden
```

Then verification step 3. If the pre-check shows the email already has an account, **stop**: the bootstrap refuses existing accounts on purpose and never promotes them. Share the pre-check result and choose between a different email or an explicit, reviewed role assignment for that account.

If you keep a different password for the deployed API than for this machine, update `DATABASE_URL` on the Vercel API project with the same value, then redeploy.

---

## 4. Read-only verification SQL (Supabase SQL editor)

**Step 1 — before provisioning (expect no user, no admin):**

```sql
SELECT 'user_with_email' AS check, count(*) FROM users WHERE normalized_email = 'globalonline08@gmail.com'
UNION ALL
SELECT 'existing_admin_assignments', count(*) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
 WHERE r.code IN ('PLATFORM_ADMIN','SUPER_ADMIN');
```

**Step 2 — after the seed (expect 20 for PLATFORM_ADMIN; both lists empty):**

```sql
SELECT r.code, count(rp.id) AS permissions FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
 WHERE r.code IN ('SUPER_ADMIN','PLATFORM_ADMIN','OPERATIONS_ADMIN','ACADEMIC_ADMIN') GROUP BY r.code ORDER BY r.code;

SELECT c AS missing_required FROM unnest(ARRAY['dashboard.view','user.manage','student.view','tutor.view','tutor.manage',
  'parent.view','course.view','course.create','course.manage','class.manage','academic.manage','academic.publish',
  'enrolment.manage','enrolment.approve','attendance.view','attendance.manage','certificate.manage',
  'communication.manage','report.view','support.manage']) c
 WHERE c NOT IN (SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                 JOIN roles r ON r.id = rp.role_id WHERE r.code = 'PLATFORM_ADMIN');

SELECT p.code AS forbidden_granted FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
 JOIN roles r ON r.id = rp.role_id WHERE r.code = 'PLATFORM_ADMIN'
  AND p.code IN ('role.manage','settings.manage','audit.view','payment.view','student.create');
```

**Step 3 — after the bootstrap (expect one row: ACTIVE, verified, only PLATFORM_ADMIN; orphan counts 0):**

```sql
SELECT u.normalized_email, u.account_status, u.email_verified_at IS NOT NULL AS email_verified,
       u.deleted_at IS NULL AS not_deleted, array_agg(r.code) AS roles
  FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
 WHERE u.normalized_email = 'globalonline08@gmail.com' GROUP BY u.id;

SELECT (SELECT count(*) FROM user_roles ur WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = ur.user_id)) AS orphan_user_roles,
       (SELECT count(*) FROM user_roles ur WHERE NOT EXISTS (SELECT 1 FROM roles r WHERE r.id = ur.role_id)) AS orphan_role_refs,
       (SELECT count(*) FROM role_permissions rp WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.id = rp.permission_id)) AS orphan_permissions;
```

Re-running `npm run admin:bootstrap` afterwards must be refused with "An administrator already exists" (the one-time protection check).

---

## 5. Live login test plan (after B1)

1. `GET https://online-global-education-api.vercel.app/api/v1/health` returns 200 (**PASS 2026-12-17**, database connected).
2. One wrong password at `/admin/login` shows an error. Do this **once**, then log in correctly (5 failures lock the account).
3. Valid login lands on the admin dashboard, which loads data (this exercises `dashboard.view`).
4. A route needing a permission the role lacks (for example audit logs, `audit.view`) returns 403.
5. Reload keeps the session; refresh rotates the token; logout ends the session and a reused refresh token is rejected.
6. Optional: a student account you already hold gets 403 on admin APIs. Do not create one on live Supabase.

---

## 6. Changes (`08ec35a` pushed and deployed with owner authorization; the rest is uncommitted)

| File | Change |
| --- | --- |
| `services/api/scripts/db-connection.js`, `src/cli/tests/db-connection.spec.ts` | Added in EDU-DB-CONNECTION-FIX-01. |
| `services/api/src/modules/notifications/notifications.module.ts` | One-line export fix for B2 (committed and deployed in `08ec35a`). |
| `docs/EDU-ADMIN-001B-COMPLETION-REPORT.md` | This report. |

Not changed: `.env`, database contents, Prisma schema, migrations.
