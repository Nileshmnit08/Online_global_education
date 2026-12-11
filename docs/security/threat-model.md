# Security Threat Model (STRIDE)

**Sprint:** EDU-004 — Security, Authentication & Authorisation Architecture  
**Methodology:** STRIDE (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege)

---

## Threat & Mitigation Register

| ID | Category | Threat Scenario | Target Component | Severity | Mitigation Controls |
|---|---|---|---|---|---|
| **T-01** | **Spoofing** | Credential stuffing or OTP brute-force against student/parent/tutor login | `identity` (`/auth/login`, `/auth/otp`) | High | Argon2id hashing, Redis rate limiting (5–10 req/min), exponential lockout, hashed single-use OTPs (5m TTL, max 5 attempts), optional MFA |
| **T-02** | **Spoofing** | Stolen refresh token replayed after rotation | `identity` (`/auth/refresh`) | High | Strict refresh-token rotation; reuse detection immediately revokes the entire `user_sessions` family & emits `security_events` alert |
| **T-03** | **Elevation of Privilege** | IDOR: Student or Parent accesses another user's/child's records by guessing UUID | `students`, `parents`, `assessments`, `payments` | Critical | Backend ABAC guards (`isSelf`, `isVerifiedGuardian`, `isAssignedTutor`) on every endpoint; never rely on UI hiding |
| **T-04** | **Information Disclosure** | Cross-institution data leakage in institutional deployments | `institutions`, `courses`, `examinations` | Critical | Mandatory `institution_id` scoping in service layer + PostgreSQL Row-Level Security (RLS) policies on tenant-scoped tables |
| **T-05** | **Information Disclosure** | Minor PII leaked to external LLM providers or logs | `ai-engine`, `logging` | High | Pre-call PII scrubbing (`pii_redacted = true`), age-band prompt guardrails, log redaction middleware (zero passwords/OTPs/tokens in logs) |
| **T-06** | **Tampering** | Manipulation of financial ledger, payment webhook, or exam scores | `payments`, `examinations`, `audit_logs` | Critical | PostgreSQL `prevent_immutable_mutation()` triggers on `financial_ledger_entries`, `payment_transactions`, `audit_logs`; HMAC webhook signature verification + idempotency keys |
| **T-07** | **Tampering** | Malicious file upload (SVG/XSS, executable, oversized payload) | `content` (S3 uploads) | High | Pre-signed S3 URLs with strict MIME/size policies, private S3 buckets + CloudFront signed URLs, async malware scanning before `READY` |
| **T-08** | **Repudiation** | Admin or tutor disputes unauthorized grade change, refund, or role grant | `administration`, `assessments`, `payments` | Medium | Append-only `audit_logs` & `security_events` capturing `actor_user_id`, `before_state`, `after_state`, `ip_address`, and UTC timestamp |
| **T-09** | **Denial of Service** | Flood of AI requests, live-class token requests, or large JSON payloads | `API Gateway`, `ai-engine` | Medium | AWS WAF, Redis sliding-window rate limits, 1 MB JSON body cap, per-tier AI token quotas |
| **T-10** | **Elevation of Privilege** | Unauthorized access to live class room or recording | `live-classes`, `content` | High | Time-bound, role-scoped video tokens issued only after verifying `course_enrollments` / `tutor_id`; CloudFront signed URLs with short expiry for recordings |
