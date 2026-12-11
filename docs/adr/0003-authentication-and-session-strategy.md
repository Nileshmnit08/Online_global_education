# ADR-0003: Authentication and Session Strategy

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
The platform serves minors (COPPA/GDPR), parents, tutors, and institutional staff across mobile and web apps, requiring strong security, instant revocation, and role/resource-level authorization.

## Decision
1. Separate **Authentication** (`identity` module) from **Authorisation** (RBAC roles + ABAC resource guards).
2. Issue short-lived **JWT access tokens (15 min)** paired with **rotating refresh tokens** stored in **Redis** with device/session metadata for immediate revocation.
3. Enforce **Verifiable Parental Consent (VPC)** states (`PENDING_PARENTAL_CONSENT`) for users below country-configured digital consent age thresholds.

## Consequences
- **Positive:** Stateless fast verification at the edge/API layer with stateful revocation and multi-device session visibility.
- **Negative:** Refresh rotation requires careful client-side concurrency handling (token refresh locks in Flutter/Next.js).
