# EDU-AUTH-001 — E2E & Frontend Verification Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-12-15

## Frontend Automated Checks (`apps/web`)

| Check | Command | Result | Details |
|---|---|---|---|
| **TypeScript Typecheck** | `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS** | 0 errors |
| **Vitest Suite** | `npm.cmd test` (`vitest run`) | **PASS** | **30** test files passed, **1** skipped (`tests/apiUrl.live.test.ts`); **391** tests passed, **2** skipped (393 total) |
| **Next.js Production Build** | `npm.cmd run build` (`next build`) | **PASS** | Compiled in 5.3s, TypeScript 18.6s, 79/79 static pages generated (including `/forgot-password` and `/reset-password`) |

## End-to-End Scenario Coverage

| Scenario | Status | Notes |
|---|---|---|
| **A. Registered user recovery** | **PASS (API/Local SMTP)** / **BLOCKED (External Inbox)** | Token creation, local TCP SMTP `250 OK` delivery, token validation, password update, and session revocation verified in Jest; live external inbox delivery requires `EMAIL_PROVIDER=smtp` + `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS` in `.env` |
| **B. Unknown email** | **PASS** | Returns generic `200` acknowledgement; no account created |
| **C. Invalid / expired / reused token** | **PASS** | Rejected by `POST /reset/validate` and `POST /reset`; frontend `PasswordRecoveryFlow` pre-validates `?token=` and displays `INVALID_TOKEN` state |
| **D. Duplicate requests & rate limiting** | **PASS** | `@Throttle` (5/60s) and `revokeActiveRequests` enforce single active email token |
| **E. Email delivery failure** | **PASS** | `SmtpEmailAdapter` `550` failure and `UnconfiguredEmailAdapter` return `FAILED`; `PasswordRecoveryService` logs internally and records `PASSWORD_RESET_DELIVERY_FAILED` without leaking errors |
| **F. Security & cross-user isolation** | **PASS** | SHA-256 token hashing, timing-safe comparison, approved redirect origin check, no `localStorage` token storage |
| **G. Auth regressions** | **PASS** | `identity.integration.spec.ts`, `identity.service.spec.ts`, `edu012-identity-e2e.spec.ts` all passed |
