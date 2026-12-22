# EDU-ADMIN-000 — Admin RBAC & Authorization Audit Report

**Project:** Online Global Education  
**Mode:** AUDIT ONLY — NO CODE OR DATABASE CHANGES  
**Priority:** CRITICAL

---

## 1. Current Authentication Architecture

- **Mechanism:** JWT (`access` + `refresh` tokens) with **Argon2id** password hashing (`memoryCost: 65536, timeCost: 3, parallelism: 1`), `UserSession` persistence, and `securityVersion` (`sv`) invalidation (`services/api/src/modules/identity/`).
- **Request Validation (`JwtStrategy.validate` in `services/api/src/modules/identity/strategies/jwt.strategy.ts`):**
  - Rejects non-`access` tokens or missing `sub`/`sid`.
  - Queries `identityRepo.findAuthContext(payload.sid, payload.sub)` on **every** authenticated request in one round trip.
  - Rejects revoked or expired `UserSession` rows, inactive users (`accountStatus !== 'ACTIVE'`), and mismatched `securityVersion` (`payload.sv !== user.securityVersion`).
  - **Fresh Roles:** Attaches `roles: user.roles` from the database rather than trusting `payload.roles` in the JWT, preventing stale JWT role claims after role revocation.
- **Frontend Auth & Route Guard:** `/admin/login` authenticates via `POST /api/v1/auth/login` (`apps/web/src/lib/api.ts`, access token in memory, refresh token in `httpOnly` cookie); `PortalGuard` (`apps/web/src/components/portal-shell.tsx`) gates `/admin/*` UI routes.

---

## 2. Current Authorization Architecture

- **Global Guard Chain (`services/api/src/app.module.ts`):**
  1. `ThrottlerGuard` (rate limiting)
  2. `JwtAuthGuard` (JWT + live session/user validation)
  3. `RolesGuard` (`@Roles(...)` decorator check against `user.roles`)
  4. `PermissionGuard` (`@RequirePermissions(...)` decorator check)
  5. `PolicyGuard` (ABAC/object-level policies)
- **Role & Permission Resolution (`PermissionGuard` & `PermissionService`):**
  - `PermissionGuard` (`services/api/src/modules/authorization/permission.guard.ts:41-44`) **short-circuits for `SUPER_ADMIN`**:
    ```ts
    if (user.roles.includes('SUPER_ADMIN')) {
      request.effectivePermissions = ['*'];
      return true;
    }
    ```
  - All other roles (`PLATFORM_ADMIN`, `OPERATIONS_ADMIN`, `ACADEMIC_ADMIN`, etc.) go through `PermissionService.getEffectivePermissions(userId, activeRoleHeader)`.
  - `PermissionService` filters `userRoles` where `status === 'ACTIVE'` and `!expiresAt || expiresAt > now`, checks `role.isActive`, and collects `role.permissions` from `public.role_permissions` (cached in-memory per `userId:activeRoleKey` with 60s TTL and `MAX_PERMISSION_CACHE_ENTRIES = 5000`, invalidated via `invalidateAll()` on role/permission updates).

---

## 3. Explanation for Zero `public.role_permissions` Mappings

1. **Migrations vs. SQL Seed Gap:** Initial Prisma migrations created the 11 `roles` and 25 `permissions` definitions in PostgreSQL, **but did not populate `public.role_permissions`**.
2. **`seed-rbac-roles.sql` Not Applied & Incomplete:** `services/api/prisma/seed-rbac-roles.sql` was added during `EDU-ADMIN-001`, but:
   - It has not been executed against the Supabase database (leaving `public.role_permissions` at `0` rows).
   - Even if executed as written, `seed-rbac-roles.sql` only inserts `role_permissions` for `OPERATIONS_ADMIN` and `ACADEMIC_ADMIN` — **`PLATFORM_ADMIN` has NO `INSERT INTO role_permissions` block** in `seed-rbac-roles.sql`.
3. **Why `SUPER_ADMIN` Appeared Unblocked While `PLATFORM_ADMIN` Is Blocked:** `PermissionGuard` bypasses `public.role_permissions` for `SUPER_ADMIN` (`request.effectivePermissions = ['*']`), whereas `PLATFORM_ADMIN` relies strictly on `public.role_permissions` and therefore resolves `effective = []` -> `403 Forbidden ('Missing required permissions')` on every `@RequirePermissions(...)` endpoint.

---

## 4. Actual Admin Access Requirements

- **`SUPER_ADMIN`:** Full platform control (`*`), including `role.manage`, `settings.manage`, `academic.publish`, and Super Admin governance.
- **`PLATFORM_ADMIN`:** Operational & academic platform administration **without** `role.manage` or `settings.manage` (unless explicitly granted), matching `ADMIN_ROLE_PERMISSIONS.PLATFORM_ADMIN` in `apps/web/src/lib/admin-rbac.ts` (20 permissions: `dashboard.view`, `user.manage`, `student.view`, `tutor.view`, `tutor.manage`, `parent.view`, `course.view`, `course.create`, `course.manage`, `class.manage`, `academic.manage`, `academic.publish`, `enrolment.manage`, `enrolment.approve`, `attendance.view`, `attendance.manage`, `certificate.manage`, `communication.manage`, `report.view`, `support.manage`).
- **`OPERATIONS_ADMIN`:** Operational & user/tutor/support management (`14` permissions, no `academic.manage`, `role.manage`, or `settings.manage`).
- **`ACADEMIC_ADMIN`:** Academic structure, courses, classes, assignments, examinations, and reports (`15` permissions, no `user.manage`, `role.manage`, or `settings.manage`).

---

## 5. Security Vulnerabilities & Severity

| ID | Finding | Severity | Status / Notes |
| --- | --- | --- | --- |
| SEC-01 | `public.role_permissions` is empty in Supabase (`0` rows), breaking least-privilege DB RBAC for `PLATFORM_ADMIN`, `OPERATIONS_ADMIN`, and `ACADEMIC_ADMIN` (only `SUPER_ADMIN` bypass works). | **HIGH (Operational/RBAC)** | Requires idempotent `role_permissions` seeding. |
| SEC-02 | `seed-rbac-roles.sql` omits `PLATFORM_ADMIN` mappings, so running it alone would still leave `PLATFORM_ADMIN` with `0` permissions. | **MEDIUM** | Must add `PLATFORM_ADMIN` least-privilege `role_permissions` SQL mapping before seeding. |
| SEC-03 | `PermissionService` caches permissions for up to `60s` (`ttlMs = 60_000`) when a user's role is revoked externally via direct SQL (though `RoleService` & `AuthorizationService` call `invalidateUser`/`invalidateAll` on API changes). | **LOW** | Acceptable for API-driven changes; direct SQL edits take up to 60s to expire. |
| SEC-04 | `JwtStrategy.validate` re-reads `user.roles`, `session.revokedAt`, `accountStatus`, and `securityVersion` on every request; `AccountAdminService` blocks self-escalation & last `SUPER_ADMIN` deactivation; `RoleService` protects `SUPER_ADMIN` permissions. | **PASS (Verified)** | Enforced server-side. |

---

## 6. Recommended Permission Mapping Design (Least-Privilege `PLATFORM_ADMIN`)

Map `PLATFORM_ADMIN` in `public.role_permissions` to the exact 20 operational/academic permissions already aligned with `apps/web/src/lib/admin-rbac.ts` — **excluding** `role.manage`, `settings.manage`, `audit.view`, and `payment.view` (keeping `SUPER_ADMIN`-only governance restricted to `SUPER_ADMIN`):
- `dashboard.view`, `user.manage`, `student.view`, `tutor.view`, `tutor.manage`, `parent.view`, `course.view`, `course.create`, `course.manage`, `class.manage`, `academic.manage`, `academic.publish`, `enrolment.manage`, `enrolment.approve`, `attendance.view`, `attendance.manage`, `certificate.manage`, `communication.manage`, `report.view`, `support.manage`.

---

## 7. Required Database Changes

- **Schema / Migrations:** **None required.** Existing `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, and `authorization_audit_logs` tables and foreign-key constraints are already in place.
- **Data Seed Only (Pending Authorization):** Update and run idempotent `seed-rbac-roles.sql` (`INSERT INTO role_permissions ... ON CONFLICT DO NOTHING`) for `OPERATIONS_ADMIN`, `ACADEMIC_ADMIN`, and `PLATFORM_ADMIN`.

---

## 8. Recommended Implementation Sequence

1. **Step 1:** Restore valid Supabase database credentials in `services/api/.env` (per `EDU-ADMIN-018B`).
2. **Step 2:** Add the idempotent `PLATFORM_ADMIN` `INSERT INTO role_permissions` block (excluding `role.manage` and `settings.manage`) to `services/api/prisma/seed-rbac-roles.sql`.
3. **Step 3:** Execute `seed-rbac-roles.sql` against the target database and verify `SELECT r.code, COUNT(rp.permission_id) FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id GROUP BY r.code`.
4. **Step 4:** Verify `PLATFORM_ADMIN` login and API access (`/api/v1/admin/dashboard/overview`, `/api/v1/admin/users`, `/api/v1/admin/courses`, and `403` on `/api/v1/authorization/roles` / `/api/v1/admin/settings`).

---

## 9. Test Results

- **Backend Identity, Authorization & Account-Admin Jest (`npx.cmd jest src/modules/identity src/modules/authorization src/modules/account-admin` in `services/api`):**
  - **PASS** (unit/integration suites): `10 passed, 2 skipped` suites (`36 passed, 13 skipped` tests; `.db.spec.ts` suites skipped without live PostgreSQL).
  - Covers `identity.service.spec.ts`, `identity.integration.spec.ts`, `password-recovery.*`, `verification.*`, `authorization.service.spec.ts`, `authorization.integration.spec.ts`, `admin-rbac.integration.spec.ts`, and `account-admin.spec.ts`.
- **Live Supabase DB RBAC Verification:** **BLOCKED** (per `EDU-ADMIN-018B` `P1000` invalid DB credentials in `services/api/.env`).
- **Existing Build Status (from `EDU-ADMIN-017`):** **PASS** (`services/api` `nest build` exit 0; `apps/web` `next build` exit 0).

---

## Final Decision

**Safest Path for Enabling `PLATFORM_ADMIN`:** Do **not** add a `PLATFORM_ADMIN` bypass in `PermissionGuard` (keep the `['*']` bypass restricted strictly to `SUPER_ADMIN`). Instead, keep `PermissionGuard` database-driven and populate `public.role_permissions` via an idempotent SQL seed granting `PLATFORM_ADMIN` only its 20 operational/academic permissions while withholding `role.manage`, `settings.manage`, and `audit.view`.
