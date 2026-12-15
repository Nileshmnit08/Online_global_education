# EDU-AUTH-003 — Admin Provisioning Report

**Sprint:** EDU-AUTH-003  
**Date:** 2026-12-15  
**Target Administrator Email:** `nileshmnit08@gmail.com`

## Status: BLOCKED (Awaiting Valid `DATABASE_URL` Credentials)

- **Provisioning CLI Ready:** `services/api/src/cli/bootstrap-admin.ts` (`dist/cli/bootstrap-admin.js --generate-password`) is built and unit-tested.
- **Blocker:** Prisma cannot authenticate against `aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres` with the credentials currently stored in `services/api/.env`.
- **Next Step Once `DATABASE_URL` Is Updated:**
  ```powershell
  Set-Location services/api
  $env:BOOTSTRAP_ADMIN_EMAIL = "nileshmnit08@gmail.com"
  node dist/cli/bootstrap-admin.js --generate-password
  ```
