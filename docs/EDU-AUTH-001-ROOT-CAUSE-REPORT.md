# EDU-AUTH-001 — Root Cause Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-02-15

## Primary Root Cause — No Real Email Provider Bound

1. `VerificationModule` (`services/api/src/modules/identity/verification/verification.module.ts:26`) unconditionally bound `EMAIL_PROVIDER` to `MockEmailAdapter`.
2. `services/api/.env` had `EMAIL_PROVIDER=mock` and `EMAIL_API_KEY=` (empty).
3. `MockEmailAdapter.sendEmail()` only stores emails in an in-memory `outbox[]` array and logs `"MockEmailAdapter queued email..."` — no email is ever transmitted to an SMTP server or external inbox.

## Secondary Root Causes

1. **Silent Provider Failure Swallowing:** `PasswordRecoveryService.forgotPassword()` called `await this.emailService.sendPasswordResetEmail(...)` and ignored the returned `EmailSendResult` (`status: 'FAILED' | 'SENT' | 'QUEUED'`). Provider failures were neither logged nor recorded as `PASSWORD_RESET_DELIVERY_FAILED` security events.
2. **Missing Token Pre-Validation on `/reset-password`:** `PasswordRecoveryFlow.tsx` never called `POST /api/v1/identity/password/reset/validate` on mount, so expired, invalid, or already-used tokens were only discovered after submitting a new password.
3. **Unvalidated Redirect Base URL:** `PasswordRecoveryPolicy` read `PASSWORD_RESET_BASE_URL` directly without verifying its origin against `CORS_ORIGINS` / `PUBLIC_WEB_URL`.
4. **Template & Copy Misalignment:** `renderPasswordResetRequestEmail` included a placeholder `supportEmail` and non-standard subject/CTA copy; `apps/web/src/components/recovery.tsx` did not forward `language: t.locale` to `POST /identity/password/forgot`.
