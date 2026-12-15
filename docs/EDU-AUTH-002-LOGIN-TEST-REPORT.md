# EDU-AUTH-002 — Login & Authorization Test Report

**Sprint:** EDU-AUTH-002  
**Date:** 2026-12-15

## Test Status

| Check | Status | Details |
|---|---|---|
| **CLI Unit Tests (`bootstrap-admin.spec.ts`)** | **PASS** | Verifies Argon2id hashing, duplicate `SUPER_ADMIN` refusal, existing-email refusal, missing-role refusal, `describeTarget()` credential redaction, and `generateStrongAdminPassword()` (`>= 20` chars, all 4 character classes) |
| **Authorization & Identity Integration Tests** | **PASS** | `authorization.integration.spec.ts` and `identity.integration.spec.ts` verify role-based guards, non-admin denial, suspended account denial, and session/password lifecycle |
| **Live Production Login & Dashboard Verification** | **BLOCKED** | Target database credentials in `services/api/.env` failed authentication at `aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres`, preventing live account creation and live `/admin/login` verification |
