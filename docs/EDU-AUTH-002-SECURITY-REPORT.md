# EDU-AUTH-002 — Security Report

**Sprint:** EDU-AUTH-002  
**Date:** 2026-12-15

## Provisioning & Authorization Security Controls

1. **No Public Admin Endpoint:** Per security policy, no public API endpoint was created to promote or register `SUPER_ADMIN`. Provisioning is restricted to the backend CLI (`bootstrap-admin.ts`).
2. **Duplicate & Promotion Prevention:** `bootstrapAdmin()` uses `SELECT pg_advisory_xact_lock(hashtext('bootstrap-admin'))` inside a Prisma transaction, refuses to run if any `SUPER_ADMIN` already exists, and refuses to promote an existing email account.
3. **Credential Generation & Storage:** `generateStrongAdminPassword()` generates 24-character high-entropy passwords via `crypto.randomInt`; `bootstrapAdmin()` hashes with Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) and never stores or logs plaintext passwords.
4. **Role & Guard Enforcement:**
   - `/admin/login` (`AdminLoginForm`) rejects non-admin sessions (`NOT_ADMIN`).
   - Backend `JwtAuthGuard` + `RolesGuard` enforce `ADMIN` / `SUPER_ADMIN` on admin endpoints and `SUPER_ADMIN`-only access on `AccountAdminController`.
   - Suspended accounts (`accountStatus !== 'ACTIVE'`) are rejected at login (`LOGIN_BLOCKED`) and in `reset-admin-password.ts`.
