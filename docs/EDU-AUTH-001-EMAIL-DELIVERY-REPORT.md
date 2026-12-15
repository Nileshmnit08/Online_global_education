# EDU-AUTH-001 — Email Delivery Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-12-15

## Email Provider Architecture

- **Added `SmtpEmailAdapter`** (`services/api/src/integrations/email/adapters/smtp-email.adapter.ts`): Standards-compliant RFC 5321/5322 SMTP client using Node `net`/`tls` (supports plain SMTP, `STARTTLS` on 587, implicit TLS on 465, `AUTH PLAIN` / `AUTH LOGIN`, multipart MIME, and configurable timeouts). Never logs credentials or reset tokens.
- **Added `UnconfiguredEmailAdapter`** (`services/api/src/integrations/email/adapters/unconfigured-email.adapter.ts`): Bound when no real provider is configured (or when `mock` is disallowed in `NODE_ENV=production`), returning `{ status: 'FAILED', errorMessage: 'No email provider is configured' }`.
- **Factory Binding in `VerificationModule`:** Selects `SmtpEmailAdapter` when `EMAIL_PROVIDER=smtp` and `SMTP_HOST` is set; `MockEmailAdapter` only when `EMAIL_PROVIDER=mock` and `NODE_ENV !== 'production'`; otherwise `UnconfiguredEmailAdapter`.

## Delivery States & Verification

| State | Behavior | Verification Status |
|---|---|---|
| **Request accepted by application** | `POST /api/v1/identity/password/forgot` returns generic 200 acknowledgement | **PASS** (API integration & unit tests) |
| **Email accepted by local SMTP test server** | `SmtpEmailAdapter` connects over TCP, completes `EHLO`/`MAIL FROM`/`RCPT TO`/`DATA`/`QUIT`, receives `250 OK` | **PASS** (`smtp-email.adapter.spec.ts` against local `net.createServer` SMTP server) |
| **Provider rejection / failure** | `SmtpEmailAdapter` returns `status: 'FAILED'`; `PasswordRecoveryService` logs internally and records `PASSWORD_RESET_DELIVERY_FAILED` without leaking errors to user | **PASS** (`smtp-email.adapter.spec.ts`) |
| **External production/sandbox inbox delivery** | Requires live `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and verified `EMAIL_FROM_ADDRESS` | **BLOCKED** (no external SMTP credentials or sandbox inbox configured in local `.env`) |

## Production Prerequisites

Before enabling password reset emails in production, configure:
1. `EMAIL_PROVIDER=smtp`
2. `SMTP_HOST`, `SMTP_PORT` (587 or 465), `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`
3. Verified sender identity in `EMAIL_FROM_ADDRESS` (SPF, DKIM, DMARC aligned)
4. `PASSWORD_RESET_BASE_URL=https://<your-domain>/reset-password` and matching `PUBLIC_WEB_URL` / `CORS_ORIGINS`
