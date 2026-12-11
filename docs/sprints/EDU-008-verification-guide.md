# EDU-008 — Email, Mobile OTP & Account Verification Guide

**Sprint:** EDU-008  
**Module:** `services/api/src/modules/identity/verification/`  
**Integrations:** `services/api/src/integrations/email/` & `services/api/src/integrations/sms/`

---

## 1. REST Endpoints (`/api/v1/identity/verify/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/identity/verify/email/send` | Bearer JWT | Issue CSPRNG email token (SHA-256 hashed) & dispatch email |
| `POST` | `/api/v1/identity/verify/email/confirm` | Public | Confirm email verification token (single-use) |
| `POST` | `/api/v1/identity/verify/mobile/send` | Bearer JWT | Issue 6-digit CSPRNG OTP (SHA-256 hashed) & dispatch SMS |
| `POST` | `/api/v1/identity/verify/mobile/confirm` | Bearer JWT | Verify 6-digit OTP (max attempts & expiry enforced) |
| `POST` | `/api/v1/identity/verify/resend` | Bearer JWT | Resend email or mobile verification with cooldown |
| `GET` | `/api/v1/identity/verify/status` | Bearer JWT | Return separate `EMAIL` and `MOBILE` verification statuses |

---

## 2. Environment Variables

| Variable | Default | Description |
|---|---|---|
| `EMAIL_PROVIDER` | `mock` | Email adapter selector |
| `EMAIL_API_KEY` | — | Provider API key (Secrets Manager in prod) |
| `EMAIL_FROM_ADDRESS` | `no-reply@globaledu.example.com` | Sender address |
| `SMS_PROVIDER` | `mock` | SMS adapter selector |
| `SMS_API_KEY` | — | Provider API key |
| `OTP_EXPIRY_SECONDS` | `300` | OTP lifetime (5 minutes) |
| `OTP_RESEND_COOLDOWN_SECONDS` | `60` | Minimum wait between resends |
| `OTP_MAX_ATTEMPTS` | `5` | Maximum failed OTP attempts |
| `OTP_MAX_RESENDS` | `5` | Maximum resends per hour |
| `EMAIL_VERIFICATION_EXPIRY_SECONDS` | `86400` | Email link lifetime (24 hours) |
| `VERIFICATION_BASE_URL` | `http://localhost:3001/verify-email` | Frontend link target |

---

## 3. Database Migration

Apply [0004_edu008_verification_tables.sql](../../infra/database/migrations/0004_edu008_verification_tables.sql) to add `user_verifications` and `verification_delivery_logs` with indexes on `user_id`, `verification_type`, `expires_at`, `destination`, and `delivery_status`.
