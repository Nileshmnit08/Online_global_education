# EDU-012 — Defect Register, Security Assessment & Performance Plan

**Sprint:** EDU-012 — Identity Module Integration, End-to-End Testing & Release Gate  
**Scope:** `EDU-007` through `EDU-011`

---

## 1. Defect Register

| ID | Severity | Area | Description | Status | Fix / Regression Reference |
|---|---|---|---|---|---|
| **DEF-001** | P1 | `identity` / `JwtStrategy` | Password reset must invalidate already-issued short-lived access tokens immediately, not only refresh tokens. | **Resolved (EDU-009)** | Added `users.security_version` (`sv` claim in JWT) verified in `JwtStrategy.validate()`. Covered by `password-recovery.integration.spec.ts` & `edu012-identity-e2e.spec.ts`. |
| **DEF-002** | P1 | `authorization` | Multi-role context switching (`x-active-role`) must reject any role not assigned to the authenticated user. | **Resolved (EDU-010)** | Enforced in `PermissionGuard` & `AuthorizationService.getMyAccessProfile()`. Covered by `authorization.integration.spec.ts`. |

> **Open P0 / P1 Defects:** **0** in local automated unit, integration, and E2E suites.

---

## 2. Security Validation Checklist

| Control | Verification Status |
|---|---|
| Argon2id password hashing & common-password screening | **Verified in Automated Tests** |
| Refresh-token rotation & reuse-detection family revocation | **Verified in Automated Tests** |
| SHA-256 hashed OTPs & reset tokens (zero plaintext storage/logging) | **Verified in Automated Tests** |
| Anti-enumeration generic responses on login & forgot-password | **Verified in Automated Tests** |
| Default-deny RBAC (`PermissionGuard`) & ABAC (`PolicyGuard`) | **Verified in Automated Tests** |
| Privilege escalation & self-role-assignment blocked (`403`) | **Verified in Automated Tests** |
| Cross-user profile access (`SELF_OR_ADMIN`) blocked (`403`) | **Verified in Automated Tests** |
| Magic-byte file signature validation on profile photo uploads | **Verified in Automated Tests** |
| Live PostgreSQL RLS & Staging WAF/Rate-Limit Load Validation | **Pending Live DB / Staging Environment** |

---

## 3. Performance & Reliability Benchmark Plan (Staging Target)

| Metric | Target | Measurement Status |
|---|---|---|
| Ordinary identity API P95 | `< 500 ms` | Pending Staging k6/Locust Run (exclude external email/SMS provider latency) |
| Login API P95 | `< 800 ms` | Pending Staging k6/Locust Run |
| Permission lookup P95 | `< 200 ms` | Cached in `PermissionService` (60s TTL + instant invalidation); Staging load test pending |
| Concurrent test users | `100` | Pending Staging k6/Locust Run |
| Critical identity API availability | `99.9%` | Pending Staging Observation |
