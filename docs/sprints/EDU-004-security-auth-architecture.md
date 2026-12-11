# MICRO-SPRINT EDU-004 — Security, Authentication & Authorisation Architecture

**Project:** International Online Education Platform  
**Sprint ID:** EDU-004  
**Phase:** Architecture & Foundation  
**Dependencies:** [EDU-001](./EDU-001-master-prd-architecture-baseline.md), [EDU-002](./EDU-002-system-architecture-blueprint.md), [EDU-003](./EDU-003-database-schema-design.md)  
**Status:** IN REVIEW – Deliverables Drafted

---

## 1. Sprint Objective

Design a centralized, defense-in-depth Identity and Access Management (IAM) and Security Architecture serving all 7 platform applications and all user roles (Students, Parents/Guardians, Tutors, Teachers, Academic Managers, Institution Administrators, Finance Administrators, Support Agents, and Super Administrators) under a **single `users` identity** supporting multiple roles.

---

## 2. Authentication Architecture

### 2.1 Central Authentication Flow & Provider Abstraction

```mermaid
sequenceDiagram
    participant U as User (Web / Flutter)
    participant APP as Client App
    participant GW as API Gateway / Rate Limiter
    participant AUTH as NestJS Identity Module
    participant PROV as Auth Provider Adapter (Password / OTP / OIDC / MFA)
    participant DB as PostgreSQL (IAM)
    participant RED as Redis (Sessions & Token Blacklist)

    U->>APP: Submit Credentials (Email+Pass / Mobile+OTP / OAuth)
    APP->>GW: POST /api/v1/auth/login
    GW->>AUTH: Forward Validated Request
    AUTH->>PROV: Verify Credentials / OTP
    PROV-->>AUTH: Verified Identity
    AUTH->>DB: Load User, Roles, Consent Status
    AUTH->>DB: Create user_sessions + user_devices + security_events
    AUTH->>RED: Store Active Session & Refresh Token Hash
    AUTH-->>APP: Short-Lived Access JWT (15m) + Rotating Refresh Token
    APP->>GW: GET /api/v1/protected (Bearer Access JWT)
    GW->>AUTH: Verify JWT Signature + RBAC/ABAC Guards
```

### 2.2 Supported Authentication Methods
1. **Email & Password:** Argon2id password hashing (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
2. **Mobile Number & OTP:** 6-digit CSPRNG OTP stored as SHA-256 hash in `otp_verifications` with 5-minute TTL, max 3–5 attempts, and per-phone/IP rate limits.
3. **Email Verification:** Signed/hashed single-use token in `email_verifications` (24-hour TTL).
4. **Password Reset:** Single-use hashed token in `password_reset_tokens` (15–30 min TTL); revokes all active `user_sessions` upon reset.
5. **External OAuth2 / OIDC:** Replaceable `IAuthProviderAdapter` (Google, Apple Sign-In, institutional SSO/SAML in R3) linked via `authentication_providers`.
6. **Optional MFA:** TOTP (RFC 6238) or WebAuthn/Passkeys, mandatory for `Super Administrator`, `Finance Administrator`, and `Institution Administrator`.

### 2.3 Registration & Minor Consent Flow

```mermaid
flowchart TD
    REG["User Submits Registration (DOB + Country)"] --> AGE{"Age < country.digital_consent_age?"}
    AGE -- "No (Adult)" --> ACT["Create users (ACTIVE) + Assign Role"]
    AGE -- "Yes (Minor)" --> PEND["Create users (PENDING_PARENTAL_CONSENT) + students"]
    PEND --> INV["Invite / Link Parent or Guardian"]
    INV --> VPC["Parent Completes Verifiable Parental Consent (parent_consents)"]
    VPC --> ACT_MINOR["Activate Student Account + Emit ConsentGranted"]
```

---

## 3. Token & Session Lifecycle

| Token / Artifact | Lifetime | Storage (Backend) | Storage (Client) | Rotation & Revocation |
|---|---|---|---|---|
| **Access Token (JWT)** | 15 minutes | Stateless (EdDSA / RS256 signed) | Memory only (Web) / Secure Enclave (Flutter) | Short TTL; JTI checked against Redis revocation list for high-risk events |
| **Refresh Token** | 14–30 days | SHA-256 hash in `user_sessions` + Redis | `HttpOnly; Secure; SameSite=Lax` Cookie (Web) / Keychain-Keystore (Flutter) | **Strict Rotation:** Every refresh issues a new token and invalidates the previous one; reuse of a rotated token revokes the entire session family |
| **Session Tracking** | Per device | `user_sessions` + `user_devices` | Session ID | Supports "Logout this device" and "Logout all devices" |

### Automatic Session Invalidation Triggers
All active sessions for a user are immediately revoked upon:
- Password change or password reset.
- Role or permission downgrade/revocation.
- Account suspension or deletion.
- Refresh token reuse detection (theft mitigation).
- Suspicious login detection (impossible travel / anomalous device).

---

## 4. API Security Standards

1. **Authentication Middleware:** Global `JwtAuthGuard` (opt-out only via explicit `@Public()` decorator).
2. **Authorisation Guards:** Combined `@Roles(...)` (RBAC) and `@RequirePolicy(...)` (ABAC resource ownership) guards.
3. **Input Validation:** Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
4. **Rate Limiting & Brute-Force Protection:** Redis-backed sliding-window rate limits:
   - Global API: 100 req/min per IP/user.
   - Auth endpoints (`/login`, `/otp`, `/password-reset`): 5–10 req/min per IP + exponential lockout per account/phone.
5. **Request Size Limits:** 1 MB JSON body limit; 10 MB for direct form payloads (large files use pre-signed S3 URLs).
6. **CORS & CSRF:** Strict origin allowlist per environment; `SameSite=Lax` + CSRF double-submit/custom-header check for cookie-authenticated web flows.
7. **SQL Injection Protection:** Parameterized queries exclusively via ORM/query builder; raw string interpolation prohibited.
8. **Secure File Uploads:** Pre-signed S3 URLs with enforced MIME allowlist, max byte size, and async malware scanning before marking `content_assets.status = 'READY'`.
9. **API Versioning:** `/api/v1/...` URI versioning.

---

## 5. Student Data Protection, Privacy & Consent Framework

- **Data Minimisation:** Collect only attributes required for the user's active role and country configuration.
- **Guardian Consent (`parent_consents`):** Verifiable parental consent required for minors before activating learning, live-class, or AI features.
- **Educational Record Protection (FERPA / GDPR / DPDP):**
  - Strict separation between public catalog data and private student learning/assessment records.
  - Self-service **Data Export** (async JSON/PDF bundle) and **Data Deletion/Anonymization** workflows.
- **Age-Appropriate AI Safety:** `ai-engine` receives student age band / grade level without PII (`pii_redacted = true` in `ai_messages`).
- **Market Applicability:** Country-specific legal rules (COPPA, FERPA, GDPR, India DPDP) are parameterized in `countries` and `system_settings` and reviewed with legal counsel prior to each regional launch.

---

## 6. Security Monitoring & Audit Logging Standards

### Logged Events (`security_events` & `audit_logs`)
- Successful & failed logins, OTP verifications, password resets.
- Role assignments, permission changes, institution membership changes.
- Session creation, refresh-token reuse alerts, session revocation.
- Sensitive record access (bulk student exports, financial ledger/payout views, admin impersonation).

### Redaction & Log Hygiene Rules
- **NEVER log:** Raw passwords, password hashes, OTP codes, JWTs, refresh tokens, API keys, or full payment card/bank numbers.
- Mask emails/phones in debug logs (`u***@example.com`).
- `audit_logs` and `security_events` are **append-only** (protected by PostgreSQL immutability triggers).

---

## 7. Security Database Review

To satisfy EDU-004 Section 9, the schema in [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) is extended with [0002_security_auth_tables.sql](../../infra/database/migrations/0002_security_auth_tables.sql) adding:
- `password_reset_tokens` (hashed token, expiry, single-use `used_at`)
- `email_verifications` (hashed token, target email, expiry, `verified_at`)
- `otp_verifications` (hashed OTP, destination phone/email, attempt counter, expiry)
- `security_events` (immutable security event stream with severity, IP, user agent, metadata)

---

## 8. Deliverables Index

1. **Authentication, Token Lifecycle, API Security, Privacy & Audit Standards:** Sections 2–7 above.
2. **Role & Permission Matrix, RBAC/ABAC Design, Parent & Institution Policies:** [docs/security/rbac-abac-matrix.md](../security/rbac-abac-matrix.md)
3. **Security Threat Model (STRIDE):** [docs/security/threat-model.md](../security/threat-model.md)
4. **Security Database Migration:** [infra/database/migrations/0002_security_auth_tables.sql](../../infra/database/migrations/0002_security_auth_tables.sql)

---

## 9. Security Test Cases & Acceptance Criteria

### Required Security Validation Tests
1. Unauthenticated requests to protected endpoints return `401 Unauthorized`.
2. Student A attempting to read/modify Student B's profile, submissions, or results returns `403 Forbidden`.
3. Parent A attempting to access an unlinked child's data returns `403 Forbidden`.
4. Tutor A attempting to access students/assignments outside their assigned courses/classes returns `403 Forbidden`.
5. Institution A user attempting to access Institution B records is blocked at both service guard and PostgreSQL RLS layers.
6. Revoked or expired access/refresh tokens are rejected (`401`); reuse of a rotated refresh token revokes the entire session family.
7. Role/permission updates take effect immediately on next request/refresh.
8. Brute-force login/OTP attempts trigger rate limiting (`429 Too Many Requests`).
9. `audit_logs` and `security_events` contain zero raw credentials, OTPs, or JWTs.

### Acceptance Criteria (EDU-004)
1. Authentication architecture is approved.
2. Role and permission matrix is approved.
3. Multi-role identity design is approved.
4. Parent and guardian security is documented.
5. Institution isolation is documented.
6. Token lifecycle is documented.
7. API security standards are defined.
8. Privacy and consent requirements are documented.
9. Threat model is reviewed.
10. Security test cases are approved.

**Next Sprint:** EDU-005 — Cloud Infrastructure, DevOps & CI/CD Architecture.
