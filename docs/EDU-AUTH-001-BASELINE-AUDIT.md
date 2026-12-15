# EDU-AUTH-001 — Baseline Audit

**Sprint:** EDU-AUTH-001  
**Project:** Online Global Education  
**Date:** 2026-12-15

## 1. Authentication Architecture

- **System:** Custom NestJS identity service (`services/api/src/modules/identity/`) backed by PostgreSQL + Prisma, Argon2 password hashing, and JWT access/refresh tokens. No Supabase Auth is used.
- **API Endpoints (`PasswordRecoveryController` at `/api/v1/identity/password`):**
  - `POST /forgot` (`@Public`, `@Throttle({ default: { limit: 5, ttl: 60000 } })`)
  - `POST /reset/validate` (`@Public`, `@Throttle({ default: { limit: 10, ttl: 60000 } })`)
  - `POST /reset` (`@Public`, `@Throttle({ default: { limit: 5, ttl: 60000 } })`)
  - `POST /recovery/otp/send` & `POST /recovery/otp/verify`
  - `POST /change` & `GET /security-events` (authenticated)
- **Frontend Routes (`apps/web` + `apps/public-web`):**
  - `/forgot-password` and `/reset-password` render `Recovery` (`apps/web/src/components/recovery.tsx`) wrapping `PasswordRecoveryFlow` (`apps/public-web/src/components/recovery/PasswordRecoveryFlow.tsx`).

## 2. Baseline Configuration Audit

- `services/api/.env` had `EMAIL_PROVIDER=mock`, `EMAIL_API_KEY` empty, `PASSWORD_RESET_EXPIRY_SECONDS=900`, `PASSWORD_RESET_BASE_URL=http://localhost:3001/reset-password`, `CORS_ORIGINS=http://localhost:3001,http://localhost:3002`.
- `VerificationModule` (`services/api/src/modules/identity/verification/verification.module.ts`) unconditionally bound `EMAIL_PROVIDER` to `MockEmailAdapter`.
- No SMTP or transactional email adapter existed in `services/api/src/integrations/email/adapters/`.
