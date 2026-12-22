# 16 — Testing Architecture & Baseline Results

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Test Inventory by Category

| Category | Location / Pattern | Runner | File Count | Notes |
|---|---|---|---|---|
| **Web Unit / Helper Tests** | `apps/web/tests/*.test.ts` | Vitest `^5.1.2` | **64** (0 `.tsx` component tests) | Covers API URL/client, RBAC, i18n, portal state helpers |
| **Web Playwright Mocked E2E** | `apps/web/e2e/*.spec.ts` (`page.route()`) | Playwright `^1.66.0` | **~27** | Mocked HTTP responses; not real-backend proof |
| **Web Playwright Hybrid E2E** | `apps/web/e2e/*.spec.ts` | Playwright `^1.66.0` | **5** | Mix of `page.route()` and real API refs |
| **Web Playwright Real-API E2E** | `apps/web/e2e/*-real.spec.ts`, `*-seeded.spec.ts`, `parent-*.spec.ts` | Playwright `^1.66.0` | **~35** | Requires running API + seeded DB |
| **Web Playwright Performance** | `apps/web/e2e/admin-tutors-perf.spec.ts`, `parent-dashboard-perf.spec.ts` | Playwright `^1.66.0` | **2** | Performance assertions |
| **API Unit / Service Tests** | `services/api/src/**/*.spec.ts` (excl. `.db.`, `.integration.`, `e2e`) | Jest `^29.7.0` | **72** | In-memory / mocked repositories |
| **API Real PostgreSQL DB Tests** | `services/api/src/**/*.db.spec.ts` | Jest `^29.7.0` | **34** | Skipped when `DATABASE_URL` / DB test flag unset |
| **API Integration Tests** | `services/api/src/**/*.integration.spec.ts` | Jest `^29.7.0` | **27** | Supertest + NestJS testing module |
| **API E2E Tests** | `services/api/src/tests/*e2e*.spec.ts` | Jest `^29.7.0` | **5** | `edu012`, `edu018`, `edu024`, `edu036`, `edu-tutor-e2e-001` |
| **SQL Schema Validation** | `infra/database/tests/*.sql` | `psql` | **2** | `0001_schema_validation.sql`, `0029_validation.sql` |

---

## 2. Observed Baseline Execution Results (2026-12-22)

1. **`@edu/web` Typecheck (`npm.cmd run typecheck`):** **PASS** (`0` errors).
2. **`@edu/web` Vitest (`npm.cmd test`):** **PASS** — `63 passed | 1 skipped (64)` test files; `600 passed | 2 skipped (602)` tests (`13.59s`).
3. **`@edu/api` Typecheck (`npx.cmd tsc --noEmit`):** **PASS** (`0` errors).
4. **`@edu/api` Jest (`npm.cmd test -- --passWithNoTests`):** **PASS (with DB suites skipped)** — `105 passed, 33 skipped (138 total)` suites; `474 passed, 397 skipped (871 total)` tests (`115.312s`).
   - **Observed Warning:** `A worker process has failed to exit gracefully and has been force exited. This is likely caused by tests leaking due to improper teardown.`
5. **Playwright E2E & Real-DB Tests:** **NOT TESTED** in this read-only audit (no live DB/server started).
