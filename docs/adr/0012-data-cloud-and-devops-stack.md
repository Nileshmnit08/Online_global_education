# ADR-0012: Data, Cloud, Container & CI/CD Infrastructure Stack

- **Status:** Proposed (Pending Phase 1 Sign-Off)
- **Date:** 2026-12-09
- **Sprint:** EDU-006

## Context
The platform requires ACID relational integrity, low-latency caching/queues, reproducible cloud infrastructure, and automated multi-environment delivery under full business ownership.

## Decision
1. **PostgreSQL** as the primary relational database (12–16 logical domains, UUID PKs, RLS, immutable ledger/audit triggers).
2. **Redis** for caching, rotating refresh-token session state, rate limiting, WebSocket Pub/Sub, and job queue coordination.
3. **AWS** (ECS Fargate, RDS, ElastiCache, S3, CloudFront, Route 53, ECR, Secrets Manager, CloudWatch, SQS, SES, WAF) as the cloud platform.
4. **Docker** for consistent multi-stage container builds across local dev, CI, staging, and production.
5. **Terraform** for version-controlled Infrastructure as Code (S3 + DynamoDB state locking).
6. **GitHub Actions** for CI/CD with automated test/security gates and manual production approval.

## Consequences
- **Positive:** Fully reproducible, business-owned infrastructure with zero manual production drift and clear scaling paths.
- **Negative:** Requires disciplined Terraform state governance and AWS cost monitoring via Budgets.
