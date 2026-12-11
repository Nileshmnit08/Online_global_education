# Technical Standards Document

**Sprint:** EDU-002 — System Architecture & Technical Blueprint  
**Scope:** Backend (`NestJS`), AI Services (`FastAPI`), Web (`Next.js`), Mobile (`Flutter`), and Infrastructure (`AWS`).

---

## 1. API & Communication Standards

- **Versioning:** All REST endpoints are prefixed with `/api/v1/...`. Breaking changes require a new major version (`/api/v2/`).
- **OpenAPI 3.1:** Every NestJS controller and DTO must include OpenAPI decorators; specs are auto-generated in CI and shared via `packages/api-contracts`.
- **Standard Response Envelope:**
  ```json
  {
    "data": {},
    "meta": { "requestId": "uuid", "pagination": {} },
    "error": null
  }
  ```
- **Error Format:** RFC 7807-inspired structured errors (`code`, `message`, `details`, `requestId`). Never leak stack traces or internal SQL errors in non-dev environments.
- **Idempotency:** Payment, enrollment, and webhook endpoints must support `Idempotency-Key` headers.
- **WebSockets:** Authenticated via short-lived JWT during handshake; room membership verified against `live-classes` / `examinations` authorization guards.

---

## 2. Coding & Module Boundary Standards

- **Language & Typing:** TypeScript `strict: true` across NestJS and Next.js; Python 3.12+ with Pydantic v2 and `mypy` strict typing in FastAPI; Dart null-safety in Flutter.
- **Module Isolation:**
  - Modules expose a public `*.module.ts` exporting only approved service interfaces.
  - Direct imports of another module's `entities/` or `repositories/` are forbidden and enforced via lint rules.
- **Configuration:** Zero hardcoded countries, grades, subjects, currencies, or secrets. All environment variables validated at startup using typed schemas (`zod` / `pydantic-settings`).

---

## 3. Database & Migration Standards

- **Migrations:** Forward-only, versioned migrations reviewed in PRs. Auto-sync (`synchronize: true`) is strictly prohibited outside local unit tests.
- **Timestamps & Keys:** All tables include `id` (UUIDv7), `created_at` (UTC), `updated_at` (UTC).
- **Multi-Tenancy:** Institutional tables include `institution_id` (nullable for B2C academy/marketplace records, indexed for institutional queries).
- **Auditability:** Financial, IAM, grade, and configuration mutations must write an immutable record to `audit_logs`.

---

## 4. Security & Accessibility Standards

- **OWASP ASVS Level 2:** Input validation on all boundaries, parameterized queries, output encoding, strict CORS, Helmet headers, and Redis-backed rate limiting.
- **Secrets:** Stored exclusively in AWS Secrets Manager / Parameter Store; never committed to Git.
- **WCAG 2.2 Level AA:** All Next.js web applications and Flutter mobile screens must meet WCAG 2.2 AA contrast, keyboard navigation, and screen-reader semantics.
- **COPPA / FERPA / GDPR:** PII must be tagged in schemas; minors require verifiable parental consent before full activation; AI prompts must strip PII before leaving platform boundaries.

---

## 5. Testing & Quality Gates

- **Unit Tests:** Minimum 80% coverage on business logic services (Jest for TS, Pytest for Python, `flutter test` for mobile).
- **Integration Tests:** Module-level tests against ephemeral PostgreSQL and Redis containers (Testcontainers / Docker).
- **Contract Tests:** OpenAPI schema diff checks in CI to prevent accidental breaking changes.
- **CI Pipeline Gates:** Lint + Typecheck + Unit Tests + Integration Tests + SAST/Dependency Scan must pass before merge.

---

## 6. Frontend Standards (Next.js Web & Flutter Mobile)

- **Design System:** Shared accessible component library (`packages/design-system` for Web; shared theme/widget package for Flutter) with consistent tokens, spacing, and typography.
- **Navigation:** Role-aware route guards; deep-linking support in Flutter; SEO-friendly app-router structure in Next.js `public-web`.
- **API Client:** Auto-generated or shared typed client (`packages/api-client`) built from OpenAPI 3.1 specs—no ad-hoc `fetch` calls with untyped payloads.
- **Authentication State:** Centralised auth provider managing in-memory access JWTs, transparent refresh-token rotation lock (single in-flight refresh), and automatic redirect on `401`.
- **Error & Loading States:** Standard skeleton/loading indicators, retryable error boundaries, and user-friendly localized error messages mapped from API error codes.
- **Form Validation:** Shared schema validation (`zod` on Web / `packages/validation` + matching client validators in Flutter) mirroring backend DTO rules.
- **Accessibility:** Mandatory **WCAG 2.2 Level AA** compliance (keyboard navigation, ARIA landmarks, color contrast, screen-reader labels).

---

## 7. Git, CI/CD & Release Standards

- **Branch Strategy:** Trunk-based development on `main` with short-lived `feat/<sprint>-<slug>`, `fix/<slug>`, and `chore/<slug>` branches.
- **Pull Request Reviews:** Minimum 1–2 approvals required; architectural/DB/security changes require architect sign-off; all CI checks must pass before merge.
- **Commit Standards:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) referencing sprint IDs where applicable (e.g., `feat(edu-007): add central auth module`).
- **Release Tagging:** Semantic versioning (`vMAJOR.MINOR.PATCH`) on `main` aligned with Release 1/2/3 milestones.
- **Rollback Procedures:** Automated ECS Circuit Breaker rollback on failed `/health/ready`; immutable ECR image tags for instant manual redeploy; forward-only expand-and-contract DB migrations.

---

## 8. Observability & Operations

- **Structured Logging:** JSON logs with `timestamp`, `level`, `service`, `module`, `requestId`, `userId` (anonymized/hashed where required), and `durationMs`.
- **Tracing:** OpenTelemetry trace propagation across NestJS → Redis Queue → FastAPI AI Engine.
- **Health Checks:** `/health/live` (process liveness) and `/health/ready` (DB + Redis connectivity) on all services.
