# EDU-ADMIN-018A Completion Report — Admin Account Discovery & Secure First-Time Setup

**Project:** Online Global Education  
**Sprint:** EDU-ADMIN-018A  
**Status:** **BLOCKED** (PostgreSQL Database Unavailable on `127.0.0.1:5432`)

---

## 1. Summary Table

| Field | Result |
| --- | --- |
| Admin account found | **NOT TESTED** (Database unreachable on `127.0.0.1:5432`) |
| Admin login ID | Not available until PostgreSQL is running |
| Admin password | Never displayed; must be entered via hidden terminal prompt |
| Admin login URL | `http://localhost:3000/admin/login` (`/admin/login`) |
| Account role | `SUPER_ADMIN` (via `admin:bootstrap`) or `OPERATIONS_ADMIN` / `ACADEMIC_ADMIN` |
| Account status | **NOT TESTED** |
| Authentication test | **NOT TESTED** (Blocked on PostgreSQL) |
| Environment | Local (`d:\Online_Global_Tution`) |

---

## 2. Phase 1 — Existing Admin Authentication & Provisioning Inspection

- **Admin Login UI:** `apps/web/src/app/admin/login/page.tsx` (`/admin/login`).
- **Backend Authentication:** `POST /api/v1/auth/login` (`IdentityModule`, JWT access/refresh tokens + Argon2id password verification + global `ThrottlerGuard` + `RolesGuard` + `PermissionGuard`).
- **Existing Secure Provisioning CLI (`services/api/src/cli/bootstrap-admin.ts`):**
  - Command: `npm.cmd run build; npm.cmd run admin:bootstrap` (in `services/api`).
  - Validates email format and password strength (`12–128` chars, upper, lower, digit).
  - Hashes with Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
  - Uses `pg_advisory_xact_lock` inside a Prisma `$transaction` to prevent concurrent first-admin race conditions.
  - Reads `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` or prompts interactively with hidden password input; never prints or logs the plaintext password.
  - Refuses to run once a `SUPER_ADMIN` already exists.
- **Password Reset CLI (`services/api/src/cli/reset-admin-password.ts`):**
  - Command: `npm.cmd run admin:reset-password` (in `services/api`).

---

## 3. Blocker & How to Complete Setup

1. **Blocker:** `Test-NetConnection -ComputerName 127.0.0.1 -Port 5432` returned `TcpTestSucceeded: False`, and querying `PrismaClient` (`user.findMany`) failed with `DB_ERR`.
2. **Next Steps Once PostgreSQL Is Started:**
   1. Run Prisma migrations and RBAC seed if not yet applied (`npx.cmd prisma migrate deploy` and `seed-rbac-roles.sql` in `services/api`).
   2. Check if an admin exists, or provision the first dedicated test admin using the existing hidden-prompt CLI:
      ```powershell
      Set-Location services/api
      npm.cmd run build
      npm.cmd run admin:bootstrap
      ```
   3. Start backend (`services/api`) and frontend (`apps/web`), then sign in at `http://localhost:3000/admin/login`.
