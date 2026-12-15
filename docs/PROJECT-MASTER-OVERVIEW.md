# Online Global Education — Master Project Overview

> **Audit Baseline:** Git `main` at `62e5446` (`2026-12-15`)  
> **Scope:** Read-only repository audit across `apps/*`, `services/api`, `infra/`, `infrastructure/`, `packages/`, `.github/workflows/`, and `docs/`.

---

## 1. Product Summary

**Online Global Education** is a multi-role international online education and tutoring platform connecting:
- **Students:** Course discovery, enrolment, recorded lesson playback, progress tracking, assignments, timed examinations, scheduled classes, study planner, analytics, notifications, and verifiable certificates.
- **Parents / Guardians:** Verified parent-child linking, granular access permissions (`VIEW_ASSIGNMENTS`, `VIEW_ATTENDANCE`, `VIEW_RESULTS`, `VIEW_ENROLMENT`, `VIEW_LEARNING_PROGRESS`), child progress/assignments/classes monitoring, and tutor enquiries.
- **Tutors / Teachers:** Onboarding & verification workflow, qualifications/experience/expertise, teaching services & pricing, weekly availability & leave requests, assigned course workspace, assignment/exam evaluation, scheduled classes, student roster, reviews & reputation.
- **Administrators & Super Administrators:** User/account/role provisioning, tutor verification & service approval, course creation & curriculum CMS, enrolment oversight, certificate rules/revocation, notification monitoring, and academic oversight.
- **Institutions / Schools:** Planned in the database schema (`institutions`, `institutionId` scoping) and ADR 0010 (Release 3), but **not yet implemented** in the web portal or institutional APIs.

---

## 2. Actual Technology Stack (Verified from Manifests)

| Layer | Technology | Version / Details | Source |
|---|---|---|---|
| **Web Frontend** | Next.js (App Router, Turbopack) | `^16.5.1` | `apps/web/package.json` |
| **UI Runtime** | React / React DOM | `^19.3.1` | `apps/web/package.json` |
| **Styling & Icons** | Tailwind CSS + Lucide React | `^4.3.5` / `^1.90.0` | `apps/web/package.json` |
| **Client State & Forms** | TanStack Query + React Hook Form + Zod | `^5.108.7` / `^7.93.0` / `^4.6.7` | `apps/web/package.json` |
| **Backend API** | NestJS (`@nestjs/core`, `platform-express`) | `^10.4.0` | `services/api/package.json` |
| **Language** | TypeScript | `5.9` (web) / `^5.6.2` (api) | `package.json` files |
| **Database** | PostgreSQL (Supabase hosted) | PostgreSQL 16 (CI) / Supabase | `.github/workflows/ci-backend.yml` |
| **ORM** | Prisma (`@prisma/client` / `prisma`) | `^5.20.0` (locked `5.22.0`) | `services/api/package.json` |
| **Authentication** | JWT (`@nestjs/jwt`, `passport-jwt`) + Argon2id (`argon2`) + `httpOnly` cookie | Custom central identity | `services/api/src/modules/identity/` |
| **Security Middleware** | `helmet`, `cookie-parser`, `@nestjs/throttler`, `class-validator` | Global guards & pipes | `services/api/src/main.ts`, `app.module.ts` |
| **Testing** | Jest + Supertest (API), Vitest + Playwright (Web), SQL validation | `jest ^29.7.0`, `vitest ^5.1.2`, `@playwright/test ^1.66.0` | `package.json` files |
| **Hosting** | Vercel (`online-global-education-web`, `online-global-education-api`) | Node `22.x` (API) | Vercel team `team-alpha-0a2d` |

---

## 3. Repository Structure

| Path | Role & Status |
|---|---|
| `apps/web/` | **Only runnable frontend app** (`package.json`, Next.js 16, 100+ routes across Public, Student, Tutor, Parent, Admin). |
| `apps/public-web/src/components/` | 27 React `.tsx` components (no `package.json`); several imported by `apps/web` via `@public/*` and `externalDir: true`. |
| `apps/admin-web/src/components/` | 16 React `.tsx` components (no `package.json`); 8 imported by `apps/web/src/app/admin/[section]/page.tsx` via `@admin/*`. |
| `apps/academic-cms/src/components/` | 5 React `.tsx` components (no `package.json`, **not imported** by `apps/web`). |
| `apps/student-mobile/`, `apps/parent-mobile/`, `apps/tutor-mobile/` | 20 Flutter/Dart feature files total (no `pubspec.yaml` or `main.dart`; not runnable). |
| `packages/api-client/` | `src/identity-client.ts` (no `package.json`; not imported by `apps/web`, which uses `apps/web/src/lib/api.ts`). |
| `services/api/` | **NestJS Core API** (`18` feature modules, `38` controllers, `166` Prisma models, `90` Jest suites). |
| `infra/database/` | `34` SQL migrations (`0001`–`0034`) and `2` SQL validation scripts (`0001_schema_validation.sql`, `0029_validation.sql`). |
| `infrastructure/` | Legacy/planned AWS Terraform (`terraform/`), Dockerfiles (`Dockerfile.api/web/ai`), and `docker-compose.yml`. |
| `.github/workflows/` | `ci-backend.yml`, `ci-frontend.yml`, `ci-ai.yml`, `deploy.yml`. |
| `docs/` | Architecture, ADRs, API docs, sprint reports (`EDU-WEB-015`–`036`, `EDU-SECURITY-01`, `EDU-CATALOG-001`), and `PROJECT-*.md`. |
