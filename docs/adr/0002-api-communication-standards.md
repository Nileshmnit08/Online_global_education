# ADR-0002: API Communication Standards

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
Seven distinct web and mobile applications (Flutter and Next.js) must consume a shared backend reliably with strong type safety and backward compatibility.

## Decision
1. Standardize on **REST (JSON over HTTPS)** under `/api/v1/...` for request/response workflows, documented via **OpenAPI 3.1**.
2. Use **WebSockets** (NestJS Gateway + Redis Pub/Sub adapter) for real-time features: live class signaling/chat, exam timers, and instant notifications.
3. Enforce a uniform response envelope (`{ data, meta, error }`), strict DTO validation, and `Idempotency-Key` support on mutating commerce/enrollment endpoints.
4. Use **Internal REST / gRPC** with service-to-service authentication between NestJS (`core-api`) and FastAPI (`ai-engine`).

## Consequences
- **Positive:** Single source of truth for Flutter/TypeScript client SDK generation and consistent error handling.
- **Negative:** Requires disciplined API versioning and OpenAPI schema checks in CI.
