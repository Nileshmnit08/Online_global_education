# EDU-AUTH-002 — Provisioning Report

**Sprint:** EDU-AUTH-002  
**Date:** 2026-12-15  
**Target Admin Email:** `nileshmnit08@gmail.com`

## Provisioning Status: BLOCKED (Database Credentials Invalid)

- **Authentication Provider:** Custom NestJS JWT + Argon2id + PostgreSQL/Prisma (`services/api`).
- **Provisioning Mechanism:** Backend-only CLI `services/api/src/cli/bootstrap-admin.ts` (`npm run admin:bootstrap -- --generate-password`).
- **Enhancement Implemented:** Added `generateStrongAdminPassword()` (`24` characters, `crypto.randomInt`, all 4 character classes) and `--generate-password` one-time CLI output in `bootstrap-admin.ts`.
- **Target Database Check:** `services/api/.env` points to `aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres`, which rejected the configured database credentials (`Authentication failed against database server`).
- **Result:** Live `SUPER_ADMIN` account creation for `nileshmnit08@gmail.com` could not execute against the target database until valid `DATABASE_URL` credentials are supplied in `services/api/.env`.

## Exact Operator Command Once `DATABASE_URL` Is Valid

```powershell
Set-Location services/api
npm.cmd run build
$env:BOOTSTRAP_ADMIN_EMAIL = "nileshmnit08@gmail.com"
node dist/cli/bootstrap-admin.js --generate-password
```

- Store the one-time generated 24-character password securely, sign in at `/admin/login`, and immediately rotate the password via Account Settings (`POST /api/v1/identity/password/change`).
- Never store the generated password in Git, `.env`, or documentation.
