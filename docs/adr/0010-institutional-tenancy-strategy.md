# ADR-0010: Institutional Tenancy Strategy

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
While Release 1–2 focus on B2C academy and tutor marketplace users, Release 3 introduces the **Institution Portal** for schools and organizations requiring strict FERPA/GDPR data isolation.

## Decision
1. Adopt a **Shared Database, Logical Tenant Isolation** model (`institution_id` nullable column on user, enrollment, live-class, assessment, and analytics tables) from Release 1 schema design onward.
2. Enforce tenant scoping automatically via NestJS request context + ABAC guards (and optional PostgreSQL Row-Level Security policies for institutional queries).
3. Designate `institution_id = NULL` for platform-owned B2C/marketplace records while keeping the schema ready for future dedicated-database enterprise tenants if required.

## Consequences
- **Positive:** Avoids costly database migrations when onboarding institutions in Release 3 and guarantees data isolation by design.
- **Negative:** Every institutional query/service must consistently apply tenant scoping, enforced via automated integration tests.
