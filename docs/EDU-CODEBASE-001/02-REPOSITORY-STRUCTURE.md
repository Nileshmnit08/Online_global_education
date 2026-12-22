# 02 — Repository Structure & Git State

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Repository Scale & Package Management

- **Total Tracked/Workspace Files (excluding `node_modules`, `.git`, `.next`, `dist`, `coverage`):** `2,531` files across `579` directories.
- **Root `package.json`:** **None** (no root monorepo workspace file or `pnpm-workspace.yaml`).
- **Package Managers & Lockfiles:** `npm` (`package-lock.json` in `apps/web` and `services/api`), although `infrastructure/docker/Dockerfile.api` references `pnpm --filter @edu/api build`.

---

## 2. Top-Level Directory Tree

```text
d:\Online_Global_Tution\
├── .github/workflows/       # CI/CD: ci-backend.yml, ci-frontend.yml, ci-ai.yml, deploy.yml
├── apps/
│   ├── web/                 # Active Next.js 16.5.1 application (177 page.tsx routes)
│   ├── public-web/          # Shared public TSX components (29 files, imported via @public/*)
│   ├── admin-web/           # Shared admin TSX components (9 files, imported via @admin/*)
│   ├── academic-cms/        # Legacy/prototype TSX components (5 files, unlinked)
│   ├── student-mobile/      # Flutter/Dart stubs (14 .dart files, no pubspec.yaml)
│   ├── parent-mobile/       # Flutter/Dart stubs (2 .dart files, no pubspec.yaml)
│   └── tutor-mobile/        # Flutter/Dart stubs (4 .dart files, no pubspec.yaml)
├── packages/
│   └── api-client/          # Reference TS IdentityApiClient (no package.json)
├── services/
│   └── api/                 # Active NestJS 10.4.0 modular monolith (31 modules, Prisma 5.20.0)
├── infra/
│   └── database/            # 37 raw SQL migrations (0001–0038, no 0036) + 2 SQL validation scripts
├── infrastructure/
│   ├── docker/              # docker-compose.yml, Dockerfile.api, Dockerfile.web, Dockerfile.ai
│   ├── environments/        # dev.tfvars, staging.tfvars, prod.tfvars
│   └── terraform/           # AWS VPC, RDS Postgres 16.4, ElastiCache Redis 7.1, S3
├── docs/                    # ADRs, architecture, engineering reports, evidence, sprints, security
└── SMTP-CONFIG-TEMPLATE.txt # Untracked local SMTP template
```

---

## 3. Git Discovery (Read-Only Snapshot)

- **Current Branch:** `main`
- **Remote:** `origin` → `https://github.com/Nileshmnit08/Online_global_education.git`
- **Other Branches:** `fix/courses-page-api`, `release/class-history-join-fix`, `release/edu-e2e-002`, `web-public-release`, `remotes/origin/release/edu-tutor-e2e-004-par-002`
- **Latest 10 Commits:**
  1. `547b9f6` — `feat(student-dashboard): finalize student portal dashboard`
  2. `e755a31` — `feat(parent): collapsible dashboard panels with on-demand loading and lazy detail sections (EDU-PAR-005)`
  3. `86bb013` — `perf(parent): dashboard asks only for the sections it shows (EDU-PAR-PERF-001)`
  4. `82aa49a` — `test(parent): configurable base URL and a class-feature regression check in the live-data spec (EDU-PAR-004)`
  5. `a96d22d` — `feat(parent): monthly attendance, exam results and tutor feedback on the parent dashboard (EDU-PAR-004)`
  6. `6d4f0cf` — `fix(parent): make every dashboard card interactive (EDU-PAR-003-FIX-01)`
  7. `ff46375` — `fix(parent): keep the family composition when no child is linked (EDU-PAR-003)`
  8. `d3155a8` — `feat(parent): family-centred radial parent dashboard (EDU-PAR-003)`
  9. `a33ade8` — `feat(parent): redesign the parent dashboard and add the parent notifications page (EDU-PAR-002)`
  10. `196743c` — `feat(analytics,attendance,classes): subject report cards, student attendance page and tutor privacy (EDU-TUTOR-E2E-004)`

### Existing Working-Tree Changes (Preserved Untouched)
- **Deleted (6 files):** `apps/admin-web/src/components/tutors/AdminLeaveManagement.tsx`, `AdminModerationQueue.tsx`, `AdminReviewModerationQueue.tsx`, `AdminTutorPublicationQueue.tsx`, `AdminTutorServicesQueue.tsx`, `AdminTutorVerificationConsole.tsx` (consolidated into `apps/web`).
- **Modified:** `apps/web/src/components/admin-users/accounts.tsx`, `services/api/prisma/seed-rbac-roles.sql`, `services/api/src/cli/bootstrap-admin.ts` (+ spec), `services/api/src/modules/account-admin/*`, `services/api/src/modules/parents/tests/parent-monitoring.integration.spec.ts`, `services/api/src/modules/tutors/*`, `services/api/src/modules/users/*`, plus evidence screenshots/reports under `docs/evidence/` and `docs/frontend/screenshots/`.
- **Untracked:** `SMTP-CONFIG-TEMPLATE.txt`, `apps/web/e2e/admin-queues.spec.ts`, `docs/EDU-ADMIN-*.md`, `docs/EDU-DB-CONNECTION-FIX-01-REPORT.md`, `docs/evidence/EDU-PAR-*`, `docs/evidence/EDU-TUTOR-E2E-*`, `services/api/src/modules/tutors/tests/admin-tutor-decisions.spec.ts`, `services/api/src/modules/users/user-search.ts` (+ spec), `services/api/src/tests/edu-tutor-e2e-001.spec.ts`.
