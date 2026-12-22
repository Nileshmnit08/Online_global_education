# EDU-ADMIN-001A — First Platform Admin Account Setup Completion Report

**Project:** Online Global Education  
**Date:** 2026-12-17  
**Status:** CODE READY / LIVE DATABASE EXECUTION BLOCKED (`P1000` invalid DB credentials in `services/api/.env`)

---

## 1. Admin Login Page & API Contract

- **Login Page:** `apps/web/src/app/(public)/admin/login/page.tsx` -> `AdminLoginForm` (`apps/web/src/components/admin-login.tsx`)
- **API Endpoint:** `POST /api/v1/identity/login` (via `useSession().login` in `apps/web/src/lib/session.tsx` and `api()` in `apps/web/src/lib/api.ts`)
- **Request Payload (`LoginDto` in `services/api/src/modules/identity/dto/login.dto.ts`):**
  ```json
  {
    "identifier": "<email>",
    "password": "<password>"
  }
  ```
- **Client-Side Role Gate:** `AdminLoginForm` checks `canAccess('admin', result.user.roles)` (`apps/web/src/lib/access.ts`), allowing `SUPER_ADMIN`, `OPERATIONS_ADMIN`, `ACADEMIC_ADMIN`, and `PLATFORM_ADMIN`. Non-admin accounts are immediately logged out with `"This account does not have administrator access."`.

---

## 2. Authentication, Prisma & RBAC Inspection

- **Password Hashing (`services/api/src/modules/identity/identity.service.ts`):** `argon2.hash` / `argon2.verify` using `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Session & JWT Validation (`services/api/src/modules/identity/strategies/jwt.strategy.ts`):**
  - Validates `type === 'access'`, `sub`, `sid`, active `UserSession` (`!revokedAt && expiresAt >= now`), `accountStatus === 'ACTIVE'`, and `securityVersion`.
  - Reads `user.roles` fresh from the database on every request.
- **Permission Enforcement (`services/api/src/modules/authorization/permission.guard.ts` & `permission.service.ts`):**
  - Only `SUPER_ADMIN` short-circuits to `['*']`.
  - `PLATFORM_ADMIN` and all other roles resolve effective permissions from `public.role_permissions` via `PermissionService.getEffectivePermissions`.

---

## 3. Root Cause: Zero `role_permissions` Records

1. Prisma migrations created `roles`, `permissions`, and `role_permissions` tables, but did not seed `role_permissions` mappings.
2. `services/api/prisma/seed-rbac-roles.sql` was not executed against the live Supabase database, and previously only contained `INSERT INTO role_permissions` blocks for `OPERATIONS_ADMIN` and `ACADEMIC_ADMIN` — omitting `PLATFORM_ADMIN`.
3. **Fix Applied (`services/api/prisma/seed-rbac-roles.sql`):** Added an idempotent `INSERT INTO role_permissions ... ON CONFLICT DO NOTHING` block for `PLATFORM_ADMIN` granting only the 20 least-privilege operational/academic permissions defined in `ADMIN_ROLE_DEFAULT_PERMISSIONS.PLATFORM_ADMIN` (`services/api/src/modules/authorization/admin-roles.ts`), excluding `role.manage`, `settings.manage`, `audit.view`, `payment.view`, and `student.create`.

---

## 4. Secure One-Time `PLATFORM_ADMIN` Bootstrap Implementation

Updated `services/api/src/cli/bootstrap-admin.ts` and `services/api/src/cli/tests/bootstrap-admin.spec.ts`:

- **Least-Privilege Role:** Assigns `PLATFORM_ADMIN` (never `SUPER_ADMIN`).
- **Authorization Config Pre-Validation:** Inside the transaction, verifies that `PLATFORM_ADMIN` exists, `isActive === true`, and `role_permissions` contains all 20 required permissions in `ADMIN_ROLE_DEFAULT_PERMISSIONS.PLATFORM_ADMIN`. Refuses with `BootstrapRefused` if `role_permissions` is empty or incomplete.
- **One-Time Guard:** Acquires `pg_advisory_xact_lock(hashtext('bootstrap-admin'))` and refuses if any `PLATFORM_ADMIN` or `SUPER_ADMIN` assignment already exists in `user_roles`, or if the email already belongs to an existing account.
- **Secure Terminal Input & No Secret Output:** Prompts for email and hidden password (with confirmation) via TTY `readline`, hashes with `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`), and never prints passwords or hashes (removed `--generate-password` console output).

---

## 5. Verification & Test Matrix

| Check / Test | Status | Evidence / Notes |
| --- | --- | --- |
| NestJS API Build (`npm.cmd run build` in `services/api`) | **PASS** | `prisma generate && nest build` exited with code `0`. |
| `bootstrap-admin.spec.ts` (unit tests) | **PASS** | Verified `PLATFORM_ADMIN` assignment, `argon2id` hashing, refusal when `role_permissions` empty/incomplete, refusal when admin exists, refusal on existing email, and input validation. |
| Successful login, `/me`, refresh rotation, logout (`identity.integration.spec.ts`) | **PASS** | Verified in-memory NestJS integration suite (`11 passed, 2 skipped` suites; `47 passed, 13 skipped` tests). |
| Invalid password & brute-force lockout (`admin-rbac.integration.spec.ts`) | **PASS** | Verified `401` on invalid credentials and `429` lockout after 5 failed attempts. |
| Unauthorized access (`401` unauthenticated, `403` `STUDENT` on admin routes) | **PASS** | Verified in `admin-rbac.integration.spec.ts`. |
| Session expiry (`401` on expired access token / expired JWT session) | **PASS** | Verified in `identity.integration.spec.ts` and `admin-rbac.integration.spec.ts`. |
| Admin route protection & `SUPER_ADMIN`-only governance guard | **PASS** | Verified in `admin-rbac.integration.spec.ts`. |
| Live DB RBAC seeding (`seed-rbac-roles.sql`) | **BLOCKED** | `PrismaClientInitializationError` (`P1000`): invalid database credentials for `postgres` at `aws-0-ap-northeast-1.pooler.supabase.com` in `services/api/.env`. |
| Interactive `PLATFORM_ADMIN` account creation (`admin:bootstrap`) | **BLOCKED** | Blocked by invalid `DATABASE_URL` credentials in `services/api/.env` and requires owner's interactive terminal input for email/password. |
| Live PostgreSQL `.db.spec.ts` & browser E2E login against `/admin/login` | **NOT TESTED** | Cannot run until `DATABASE_URL` is restored, `seed-rbac-roles.sql` is applied, and the owner provisions the `PLATFORM_ADMIN` account. |

---

## 6. Operator Runbook (Once `services/api/.env` `DATABASE_URL` Is Restored)

1. Apply the idempotent RBAC seed (`services/api/prisma/seed-rbac-roles.sql`) against the database.
2. Run the interactive bootstrap CLI in `services/api` (enter the Admin email and password at the hidden terminal prompts):
   ```powershell
   Set-Location services\api
   npm.cmd run build
   npm.cmd run admin:bootstrap
   ```
3. Re-running `npm.cmd run admin:bootstrap` afterwards will be refused (`An administrator already exists`).
4. Sign in at `/admin/login` with the bootstrapped `PLATFORM_ADMIN` email and password.
