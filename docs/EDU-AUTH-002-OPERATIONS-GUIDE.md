# EDU-AUTH-002 — Admin Provisioning & Recovery Operations Guide

**Sprint:** EDU-AUTH-002  
**Date:** 2026-12-15

## 1. Provisioning the Initial Super Admin

1. Ensure `services/api/.env` has valid `DATABASE_URL` credentials for the target database and all Prisma migrations (`0001`–`0035`) are applied (`npx prisma migrate deploy`).
2. Run from `services/api`:
   ```powershell
   npm.cmd run build
   $env:BOOTSTRAP_ADMIN_EMAIL = "nileshmnit08@gmail.com"
   node dist/cli/bootstrap-admin.js --generate-password
   ```
3. Copy the one-time generated 24-character password from the terminal output into a secure password manager.
4. Sign in at `/admin/login` with `nileshmnit08@gmail.com` and the generated password, then rotate to a private password in Account Settings (`POST /api/v1/identity/password/change`).

## 2. Emergency Super Admin Password Reset

If all Super Admin sessions are locked out and email recovery is unavailable:
```powershell
Set-Location services/api
npm.cmd run build
npm.cmd run admin:reset-password
```
- Enter the Super Admin's email and new password (hidden prompt).
- All active sessions are revoked and `ADMIN_PASSWORD_RESET` is recorded in `authentication_events`.

## 3. Creating Additional Admins

- Never use `admin:bootstrap` after the initial Super Admin exists (it refuses by design).
- Sign in as `SUPER_ADMIN` and use the Admin Portal (`Users & Roles` / `AccountAdminController`) to invite or provision additional `ADMIN` accounts.
