# EDU-AUTH-001 — Implementation Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-12-15  
**Scope:** Local implementation only (`apps/web`, `apps/public-web`, `services/api`)

## Files Changed & Created

### Backend (`services/api`)
- `src/integrations/email/adapters/smtp-email.adapter.ts` (new): RFC 5321/5322 SMTP adapter over `net`/`tls` (`STARTTLS`, `AUTH PLAIN`/`LOGIN`, MIME multipart).
- `src/integrations/email/adapters/unconfigured-email.adapter.ts` (new): Fail-closed adapter when no provider is configured or `mock` is used in production.
- `src/modules/identity/verification/verification.module.ts`: `EMAIL_PROVIDER` factory selecting `smtp` vs `mock` (non-prod) vs `unconfigured`.
- `src/integrations/email/email-templates.ts`: Branded `Global Online Education` reset template (`Reset Your Global Online Education Password`, `Reset Your Password`, `Reset My Password`, expiry notice, no invented support email).
- `src/modules/identity/password-recovery/password-recovery.policy.ts`: Origin validation for `PASSWORD_RESET_BASE_URL` against `CORS_ORIGINS` and `PUBLIC_WEB_URL`.
- `src/modules/identity/password-recovery/password-recovery.service.ts`: Inspects `EmailSendResult`, logs internal failures, and records `PASSWORD_RESET_DELIVERY_FAILED` security events without disclosing failures to callers.
- `src/integrations/email/tests/smtp-email.adapter.spec.ts` (new): TCP SMTP server delivery, 550 rejection, unconfigured adapter, and redirect origin policy tests.
- `.env.example`: Documented `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`.

### Frontend (`apps/web` & `apps/public-web`)
- `apps/public-web/src/components/recovery/PasswordRecoveryFlow.tsx`: Added `onValidateToken` mount check (`VALIDATING_TOKEN` and `INVALID_TOKEN` states), duplicate-submit guards, token clearing on completion, and updated Forgot/Reset Password copy.
- `apps/web/src/components/recovery.tsx`: Wired `onValidateToken` to `POST /identity/password/reset/validate` and forwarded `language: t.locale` to `POST /identity/password/forgot`.
- `apps/web/src/i18n/messages/{en,hi,es,fr,de}.ts`: Added `validatingToken`, `invalidTokenTitle`, `invalidTokenText`, `requestNewLink` and updated recovery copy.
