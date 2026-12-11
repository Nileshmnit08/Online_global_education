# EDU-009 — Password Reset & Account Recovery Guide

**Sprint:** EDU-009  
**Module:** `services/api/src/modules/identity/password-recovery/`  
**Dependencies:** EDU-007 (`identity`), EDU-008 (`verification`, `EmailService`, `SmsService`)

---

## 1. REST Endpoints (`/api/v1/identity/password/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/identity/password/forgot` | Public | Generic anti-enumeration recovery request (verified email/mobile only) |
| `POST` | `/api/v1/identity/password/reset/validate` | Public | Check whether a reset token is active and unexpired |
| `POST` | `/api/v1/identity/password/reset` | Public | Enforce password policy, update Argon2id hash, increment `security_version`, revoke all sessions |
| `POST` | `/api/v1/identity/password/recovery/otp/send` | Public | Send recovery OTP to verified mobile number |
| `POST` | `/api/v1/identity/password/recovery/otp/verify` | Public | Verify recovery OTP and issue single-use `resetToken` |
| `GET` | `/api/v1/identity/password/security-events` | Bearer JWT | Return requesting user's own `password_security_events` |

---

## 2. Database Migration

Apply [0005_edu009_password_recovery.sql](../../infra/database/migrations/0005_edu009_password_recovery.sql) to add:
- `users.password_changed_at` & `users.security_version`
- `password_reset_requests`
- Immutable `password_security_events`
