# ADR-0004: Database Ownership and Migration Strategy

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
All 22 backend modules share a PostgreSQL primary database initially, which risks table coupling if ownership is not strictly governed.

## Decision
1. Organize PostgreSQL into **12 logical domains**, with every table assigned to exactly one owning NestJS module.
2. Prohibit cross-module SQL joins or direct repository imports; cross-module data needs must use service interfaces, domain events, or read-optimized projections.
3. Use **forward-only, versioned migrations** run as a dedicated CI/CD step before application rollout; prohibit `synchronize: true` in all deployed environments.

## Consequences
- **Positive:** Enables future schema/microservice extraction without untangling shared tables and ensures safe production rollouts.
- **Negative:** Some cross-domain reporting queries require event-driven read projections in the `analytics` module.
