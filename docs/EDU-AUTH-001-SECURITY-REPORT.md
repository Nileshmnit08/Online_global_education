# EDU-AUTH-001 — Security Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-12-15

## Security Controls Verified

1. **Email Enumeration Prevention:** `POST /api/v1/identity/password/forgot` always returns the same `200` `GENERIC_ACK` regardless of whether the email exists, is unverified, is suspended, or if SMTP delivery fails.
2. **Cryptographic Token Lifecycle:**
   - 32-byte (`randomBytes(32).toString('hex')`) single-use tokens; only SHA-256 hashes are persisted in PostgreSQL (`password_reset_requests.token_hash`).
   - Configurable expiry (`PASSWORD_RESET_EXPIRY_SECONDS=900`, 15 minutes).
   - Previous active requests for the same user/method are revoked on new request (`revokeActiveRequests`).
   - `consumeAndUpdatePassword()` atomically marks the token consumed, updates the Argon2 password hash, and revokes all active refresh sessions.
3. **Token Pre-Validation & No Insecure Storage:**
   - `PasswordRecoveryFlow` validates `?token=...` via `POST /identity/password/reset/validate` on load and clears `resetToken` from React state immediately after reset; nothing is stored in `localStorage` or `sessionStorage`.
4. **Open-Redirect / Host-Header Protection:**
   - `PasswordRecoveryPolicy` validates `PASSWORD_RESET_BASE_URL` against approved origins (`CORS_ORIGINS` / `PUBLIC_WEB_URL`) rather than trusting request `Host` or `Referer` headers.
5. **Rate Limiting & Log Hygiene:**
   - `@Throttle` limits `forgot` (5/60s), `reset/validate` (10/60s), and `reset` (5/60s).
   - Neither `SmtpEmailAdapter`, `MockEmailAdapter`, nor `PasswordRecoveryService` logs reset tokens, SMTP credentials, or user passwords.
