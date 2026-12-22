# 15 — External Integrations & Infrastructure

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Integration Matrix (Verified Against Source & `package.json`)

| Domain | Provider | Source Files | Env Var Names (Values Never Printed) | SDK Package | Status | Security Concerns |
|---|---|---|---|---|---|---|
| **Database** | PostgreSQL / Supabase-compatible | `services/api/prisma/schema.prisma`, `src/database/database-diagnostics.ts` | `DATABASE_URL`, `TEST_DATABASE_URL`, `SKIP_DB_CONNECT` | `@prisma/client@^5.20.0`, `prisma@^5.20.0` | **Active** | Enforce SSL in prod `DATABASE_URL`. |
| **Web Proxy / Hosting** | Next.js / Vercel-ready | `apps/web/next.config.ts` | `API_URL`, `VERCEL_ENV`, `CORS_ORIGINS`, `PUBLIC_WEB_URL` | `next@^16.5.1` | **Active** (no root `vercel.json`) | Security headers configured in `next.config.ts`. |
| **Object Storage** | Local FS + Mock (Terraform S3 only) | `learning-content/storage/private-object-storage.adapter.ts`, `integrations/storage/mock-storage.adapter.ts` | `STORAGE_SIGNING_SECRET`, `PRIVATE_STORAGE_DIR`, `PRIVATE_STORAGE_BASE_URL`, `MAX_PROFILE_PHOTO_BYTES` | Node `fs/promises`, `crypto` (no `@aws-sdk/client-s3`) | **PARTIALLY IMPLEMENTED** (local/mock only) | Ephemeral `randomBytes(32)` fallback if `STORAGE_SIGNING_SECRET` unset. |
| **AI Providers** | Gemini, OpenAI, Anthropic, Simulated, None | `modules/course-ai/providers/{gemini,openai,anthropic,simulated,no}.provider.ts` | `COURSE_AI_PROVIDER`, `COURSE_AI_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `COURSE_AI_MODEL`, `COURSE_AI_BASE_URL`, `COURSE_AI_TIMEOUT_MS` | Native `fetch` | **IMPLEMENTED & VERIFIED** (defaults to `none`; `simulated` blocked in prod) | Keys kept server-side only. |
| **Email** | Raw SMTP / Mock / Unconfigured | `integrations/email/adapters/{smtp-email,mock-email,unconfigured-email}.adapter.ts` | `EMAIL_PROVIDER`, `EMAIL_FROM_ADDRESS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_EHLO_DOMAIN`, `SMTP_TIMEOUT_MS`, `SMTP_TLS_REJECT_UNAUTHORIZED`, `EMAIL_API_KEY` | Node `net`/`tls` | **IMPLEMENTED & VERIFIED** (`EMAIL_API_KEY` unused) | `SMTP_TLS_REJECT_UNAUTHORIZED=false` risk if misconfigured. |
| **SMS** | Mock only | `integrations/sms/adapters/mock-sms.adapter.ts`, `verification.module.ts` | `SMS_PROVIDER`, `SMS_API_KEY` | None | **PLACEHOLDER** (`MockSmsAdapter` hardcoded) | `SMS_API_KEY` unused. |
| **Push Notifications** | FCM (schema/DTO only) | `notifications.service.ts`, `notifications.dto.ts` | `NOTIFICATION_JOB_SECRET` | None | **PARTIALLY IMPLEMENTED** (stores device token, no FCM SDK) | Tokens omitted from API responses. |
| **Video / WebRTC** | None | `modules/classes/*` | None | None | **NOT IMPLEMENTED** (external meeting URL only) | N/A |
| **Payments** | None | — | None | None | **NOT IMPLEMENTED** | N/A |
| **WhatsApp Support** | `wa.me` deep link | `apps/web/src/lib/whatsapp.ts` | None | None | **IMPLEMENTED** (static link) | None |
| **Monitoring / OTel / Sentry** | None | — | None | None | **NOT IMPLEMENTED** | Relies on NestJS `Logger`. |

---

## 2. Infrastructure & Deployment Files

- **Docker (`infrastructure/docker/`):** `docker-compose.yml` (`postgres:16-alpine`, `redis:7-alpine`, `minio/minio:latest`), `Dockerfile.api` (note: calls `pnpm --filter @edu/api build` while repo uses `npm` lockfiles), `Dockerfile.web`, `Dockerfile.ai` (`services/ai-engine` not yet present).
- **Terraform (`infrastructure/terraform/` & `infrastructure/environments/`):** AWS VPC (`network`), RDS Postgres 16.4 + KMS (`database`), ElastiCache Redis 7.1 + private S3 bucket (`cache_storage`), `dev/staging/prod.tfvars`.
- **CI/CD (`.github/workflows/`):** `ci-backend.yml` (runs `0001`+`0002` SQL + Jest + build), `ci-frontend.yml` (typecheck + Vitest + build), `ci-ai.yml` (placeholder), `deploy.yml` (echo placeholders for ECR/ECS).
