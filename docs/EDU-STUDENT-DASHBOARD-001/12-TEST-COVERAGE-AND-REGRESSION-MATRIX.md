# 12 — Test Coverage & Regression Matrix

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Scenario Coverage Matrix

| # | Scenario | Automated Test Coverage | Type (Mocked vs Real DB) | Status |
|---|---|---|---|---|
| 1 | Authenticated student opens dashboard | `apps/web/e2e/dashboard.spec.ts` | Mocked Playwright | **PASS (Mocked)** / **NOT TESTED (Real API)** |
| 2 | Unauthenticated user redirected | `e2e/dashboard.spec.ts`, `tests/rules.test.ts` | Mocked Playwright + Vitest | **Verified (Mocked)** |
| 3 | Non-student role blocked on frontend | `e2e/dashboard.spec.ts` (`TUTOR` → `/tutor/dashboard`), `tests/rules.test.ts` | Mocked Playwright + Vitest | **Verified (Mocked)** *(Backend lacks `@Roles('STUDENT')` on several `/students/me/*` routes)* |
| 4 | Student A cannot access Student B data | `students-dashboard.db.spec.ts`, `academic-integrity.db.spec.ts`, `student-exposure.spec.ts` | Real DB Jest (`.db.spec.ts`) + Unit | **33 DB suites skipped without live DB** |
| 5 | Student with no enrolments sees empty state | `e2e/dashboard.spec.ts` | Mocked Playwright | **Verified (Mocked)** |
| 6 | Multiple courses & subject progress accurate | `tests/studentDashboard.test.ts`, `e2e/dashboard.spec.ts`, `learning-delivery.*.spec.ts` | Vitest + Mocked E2E + Jest | **Verified (Unit/Mocked)** |
| 7 | Assignment & exam info accurate | `tests/studentDashboard.test.ts`, `e2e/dashboard.spec.ts`, `assignments.integration.spec.ts`, `assessments.integration.spec.ts` | Vitest + Mocked E2E + Jest | **Verified (Non-DB)** |
| 8 | Class info & join authorization | `e2e/dashboard.spec.ts`, `classes.db.spec.ts`, `eligibility.spec.ts` | Mocked E2E + Unit + DB | **Verified (Unit/Mocked)** |
| 9 | API failure isolation & retry | `e2e/dashboard.spec.ts` | Mocked Playwright | **Verified (Mocked)** *(Header overview error has no retry button)* |
| 10 | Session expiry handled | `tests/api.test.ts`, `edu012-identity-e2e.spec.ts` | Vitest + Jest | **Verified** |
| 11 | Mobile (`360px`/`390px`) & Desktop (`1440px`) | `e2e/dashboard.spec.ts` | Mocked Playwright | **Verified (Mocked)** *(Live Chrome blocked)* |
| 12 | Outdated Real-API Dashboard E2E | `e2e/dashboard-seeded.spec.ts`, `e2e/student-seeded.spec.ts` | Real-API Playwright | **BROKEN / OUTDATED** (asserts pre-redesign widget titles) |
