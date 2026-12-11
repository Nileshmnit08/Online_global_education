# ADR-0005: Domain Events and Background Processing

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
Actions such as payment completion, exam submission, video recording readiness, and notifications span multiple modules and involve slow I/O that must not block HTTP requests.

## Decision
1. Use an **in-process Domain Event Bus** for decoupled cross-module notifications within the modular monolith.
2. Offload heavy, retryable, or external-I/O workloads (transcoding triggers, bulk institutional imports, AI indexing, email/SMS/push fan-out) to a **Queue-based Background Worker** (BullMQ on Redis initially, with an abstraction compatible with AWS SQS).
3. Enforce idempotent job handlers, exponential backoff retries, and Dead-Letter Queues (DLQs) for failed jobs.

## Consequences
- **Positive:** Keeps API latency low, prevents cascading failures from third-party outages, and prepares the system for async microservice extraction.
- **Negative:** Introduces eventual consistency for side effects, requiring clear UI feedback and monitoring of queue depth/DLQs.
