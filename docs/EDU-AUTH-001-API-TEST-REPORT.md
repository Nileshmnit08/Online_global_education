# EDU-AUTH-001 — API Test Report

**Sprint:** EDU-AUTH-001  
**Date:** 2026-12-15

## Automated Test & Build Results (`services/api`)

| Check | Command | Result | Details |
|---|---|---|---|
| **Jest Suite** | `npm.cmd test` (`jest`) | **PASS** | **73** suites passed, **21** skipped (`*.db.spec.ts` skipped without DB test flag); **233** tests passed, **172** skipped (405 total) |
| **SMTP & Policy Tests** | `src/integrations/email/tests/smtp-email.adapter.spec.ts` | **PASS (4/4)** | Local TCP SMTP server MIME delivery (`250 OK`), SMTP `550` rejection (`status: 'FAILED'`), `UnconfiguredEmailAdapter`, and `PasswordRecoveryPolicy` redirect origin validation |
| **Password Recovery Integration & Unit** | `password-recovery.integration.spec.ts`, `password-recovery.service.spec.ts`, `edu012-identity-e2e.spec.ts` | **PASS** | Scenarios A–G (token generation, single-use consumption, expiry, unknown email enumeration protection, OTP cooldown/throttling, session revocation, password policy, login/registration regressions) |
| **API Build** | `npm.cmd run build` (`prisma generate && nest build`) | **PASS** | Prisma Client generated and NestJS compiled cleanly |
