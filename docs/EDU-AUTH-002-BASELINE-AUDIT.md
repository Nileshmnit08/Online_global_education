# EDU-AUTH-002 — Baseline Audit

**Sprint:** EDU-AUTH-002  
**Project:** Online Global Education  
**Date:** 2026-12-15

## 1. Authentication & Role Architecture

- **Authentication System:** Custom NestJS JWT + Argon2id + PostgreSQL/Prisma identity system (`services/api/src/modules/identity/`). No Supabase Auth is used for authentication; PostgreSQL is the backing database.
- **User Model (`services/api/prisma/schema.prisma`):**
  - `User` has `email`, `normalizedEmail`, `mobileNumber`, `normalizedMobile`, `passwordHash`, `accountStatus` (`ACTIVE` | `PENDING` | `SUSPENDED`), `emailVerifiedAt`, `passwordChangedAt`, `securityVersion`.
  - **No `username` field exists.**
- **Login Flow (`IdentityService.login` & `apps/web/src/components/admin-login.tsx`):**
  - `IdentityService.login()` accepts only an email (`identifier.includes('@')`) or a mobile number (`normalizeMobile`).
  - `AdminLoginForm` at `/admin/login` renders `<Field label="Email" type="email" ... />` and checks `canAccess('admin', roles)` (`ADMIN` or `SUPER_ADMIN`).
- **Backend Guards & Account Management:**
  - Protected by `JwtAuthGuard` + `RolesGuard` (`@Roles('SUPER_ADMIN')` / `@Roles('ADMIN', 'SUPER_ADMIN')`).
  - `AccountAdminController` (`/api/v1/admin/accounts`) restricts Super Admin user/credential management to `SUPER_ADMIN`.
- **Existing Provisioning & Recovery CLIs:**
  - `services/api/src/cli/bootstrap-admin.ts` (`npm run admin:bootstrap`): Transactional, advisory-locked (`pg_advisory_xact_lock`), idempotent/refuses if any `SUPER_ADMIN` exists, never promotes existing accounts, records `ADMIN_BOOTSTRAPPED` in `authentication_events`, and verifies the Argon2id hash after creation. Requires `EMAIL_PATTERN` (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`) and password length 12–128 with upper/lower/digit.
  - `services/api/src/cli/reset-admin-password.ts` (`npm run admin:reset-password`): Resets password for an existing `ACTIVE` `SUPER_ADMIN`, increments `securityVersion`, revokes all active sessions, and records `ADMIN_PASSWORD_RESET`.

## 2. Findings & Blockers Before Provisioning

1. **Username `onlineGE` Cannot Be Used:**
   - The system requires an **email address** for administrator login and provisioning (`bootstrap-admin.ts` and `AdminLoginForm`). An email address must not be invented; the owner must provide an approved administrator email address.
2. **Target Database Authentication Failed:**
   - `services/api/.env` points to `aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres`, which rejected the configured database credentials (`Authentication failed against database server`).
   - Because the database connection failed, `SUPER_ADMIN` existence in the target database could not be verified.
3. **First-Login Password Rotation:**
   - `User` currently has `passwordChangedAt` and `securityVersion`, and `POST /api/v1/identity/password/change` exists, though no mandatory `mustChangePassword` enforcement flag is currently wired on login (to be addressed if needed once target access is confirmed).
