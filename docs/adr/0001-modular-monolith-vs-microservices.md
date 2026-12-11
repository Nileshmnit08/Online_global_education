# ADR-0001: Modular Monolith vs. Microservices

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
The platform spans 22 business modules and 7 client applications, requiring rapid Release 1 delivery, strong module boundaries, and a clear scaling path for thousands of concurrent learners.

## Decision
1. Build the core backend (`services/core-api`) as a **NestJS Modular Monolith** with strict module isolation (no cross-module database queries; communication only via public service interfaces or domain events).
2. Deploy **AI Services** (`services/ai-engine`) as a separate **Python / FastAPI** service due to its distinct runtime, dependency ecosystem, and scaling profile.
3. Preserve extraction seams so high-load modules (e.g., `live-classes`, `examinations`, `analytics`) can be extracted into independent microservices in future phases.

## Consequences
- **Positive:** Eliminates distributed-system overhead in Release 1, enables ACID transactions within modules, and simplifies CI/CD.
- **Negative:** Requires strict lint/architecture tests to prevent accidental tight coupling between modules.
