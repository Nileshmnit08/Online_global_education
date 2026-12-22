# 01 — Project Overview

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  
**Repository:** `Online_global_education` (`d:\Online_Global_Tution`)  
**Sprint Type:** Read-Only Codebase Audit and Technical Knowledge Preparation  

---

## 1. Executive Summary

The **Online Global Education** platform is a modular-monolith web application connecting **Students**, **Parents**, **Tutors**, and **Platform/Academic/Operations Administrators**.

| Layer | Technology & Version | Location | Status |
|---|---|---|---|
| **Web Frontend** | Next.js `^16.5.1`, React `^19.3.1`, TypeScript `5.9`, Tailwind CSS `^4.3.5`, TanStack React Query `^5.108.7`, `zod` `^4.6.7`, `lucide-react` `^1.90.0` | `apps/web` | **IMPLEMENTED & VERIFIED** (build/typecheck + 600 Vitest unit tests; Playwright E2E suite present) |
| **Core Backend API** | NestJS `^10.4.0`, TypeScript `^5.6.2` (strict), Prisma `^5.20.0`, Passport JWT, Argon2 `^0.41.1`, Helmet `^8.0.0`, `@nestjs/throttler` `^6.2.1` | `services/api` | **IMPLEMENTED & VERIFIED** (31 NestJS modules, 74 `@Controller` declarations, 644 HTTP route handlers; 105/138 Jest suites pass without live DB) |
| **Database** | PostgreSQL (`@prisma/client` `^5.20.0`), 168 models, 6 enums, 37 raw SQL migrations | `services/api/prisma/schema.prisma`, `infra/database/migrations/` | **IMPLEMENTED — NOT VERIFIED** (schema/SQL exist; 34 DB-backed `.db.spec.ts` suites skipped without live DB in this audit) |
| **Public & Admin Component Libs** | React/TSX component packages imported via `@public/*` and `@admin/*` | `apps/public-web`, `apps/admin-web` | **PARTIALLY IMPLEMENTED** (consumed by `apps/web`; no standalone `package.json`) |
| **Mobile Apps & Legacy CMS** | Flutter/Dart stubs (`student-mobile`, `parent-mobile`, `tutor-mobile`) & `academic-cms` TSX prototypes | `apps/*-mobile`, `apps/academic-cms` | **PLACEHOLDER** (no `pubspec.yaml` / `main.dart` / `package.json`) |
| **AI Service (`services/ai-engine`)** | Planned Python/FastAPI service (per `docs/adr/0006` & `ci-ai.yml`) | Not present (`services/api/src/modules/course-ai` handles AI via direct HTTP) | **NOT IMPLEMENTED** (FastAPI service absent; Course AI implemented inside NestJS) |
| **Payments & Subscriptions** | Planned in `docs/architecture/module-dependency-matrix.md` & `docs/adr/0008` | None | **NOT IMPLEMENTED** (no Stripe/Razorpay SDK; `/tutor/earnings` shows `ComingSoon`) |
| **Video / WebRTC** | Planned in `docs/adr/0007` | External meeting link only (`services/api/src/modules/classes`) | **PARTIALLY IMPLEMENTED** (scheduling/booking/attendance exist; no built-in WebRTC SDK) |

---

## 2. Mandatory Documentation Audit Status

| Document | Path | Status |
|---|---|---|
| README | `README.md` | Present (21 lines, early sprint index) |
| Engineering Standard | `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` | **MISSING** (not on disk or in Git history) |
| Engineering QA Standard | `docs/engineering/EDU-ENGINEERING-QA-002.md` | **MISSING** (not on disk or in Git history) |
| Technical Standards | `docs/architecture/technical-standards.md` | Present (89 lines) |
| Module Dependency Matrix | `docs/architecture/module-dependency-matrix.md` | Present (75 lines; planned 22-module matrix vs 31 actual NestJS modules) |
| Risk Register | `docs/architecture/risk-register.md` | Present (19 lines) |
| ADRs | `docs/adr/README.md`, `0001`–`0013` | Present (14 files) |
| Engineering Reports | `docs/engineering/EDU-*-COMPLETION-REPORT.md` | Present (11 files) |
| Sprint Docs | `docs/sprints/EDU-001`–`EDU-036`, `phase-2-implementation-plan.md` | Present (39 files) |
| Evidence Artifacts | `docs/evidence/EDU-*` | Present (63 directories) |
| Frontend Audit | `docs/frontend-audit/EDU-DASHBOARD-AUDIT-01.md` | Present (plus `api-docs.png`) |
| Security Docs | `docs/security/rbac-abac-matrix.md`, `threat-model.md` | Present (2 files) |

> **Governance Gate Note:** Because `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing from the repository, the engineering-standards gate is **BLOCKED** for future implementation sprints until those documents are restored or waived.

---

## 3. High-Level Architecture Diagram

```mermaid
flowchart TB
    Browser["User Browser (Public / Student / Tutor / Parent / Admin)"]
    Web["apps/web (Next.js 16.5.1, Port 3001)"]
    PubLib["apps/public-web (@public/*)"]
    AdminLib["apps/admin-web (@admin/*)"]
    Proxy["Next.js Rewrite Proxy (/api/v1/:path*)"]
    API["services/api (NestJS 10.4.0 Modular Monolith)"]
    Prisma["Prisma Client 5.20.0"]
    PG[("PostgreSQL / Supabase (168 Models)")]
    Storage["Local Private Storage / MockStorageAdapter"]
    SMTP["Raw SMTP / MockEmailAdapter"]
    AI["Gemini / OpenAI / Anthropic (via CourseAiModule)"]

    Browser --> Web
    Web --> PubLib
    Web --> AdminLib
    Web --> Proxy
    Proxy --> API
    API --> Prisma
    Prisma --> PG
    API --> Storage
    API --> SMTP
    API --> AI
```
