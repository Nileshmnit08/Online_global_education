# EDU-018 — Defect Register, Security Assessment & Performance Plan

**Sprint:** EDU-018 — Academic Engine Integration, Validation & Release Gate  
**Scope:** `EDU-013` through `EDU-017`

---

## 1. Defect Register

| ID | Severity | Area | Description | Status | Fix / Regression Reference |
|---|---|---|---|---|---|
| **DEF-003** | P1 | `academic` (`AcademicController`) | Adding `CourseContentService` dependency to `AcademicController` broke `academic.integration.spec.ts` DI wiring. | **Resolved (EDU-014)** | Updated `academic.integration.spec.ts` providers and verified full 15-suite Jest pass. |
| **DEF-004** | P2 | `academic/calendar` (`CalendarService`) | `CalendarQueryDto` string dates (`from`, `to`) caused TypeScript build error against `CalendarQueryFilter` `Date` fields. | **Resolved (EDU-015)** | Added `toFilter()` conversion in `CalendarService`; verified `nest build` exit 0. |
| **DEF-005** | P2 | `academic/groups` (`groups.dto.ts`) | Incorrect relative import path for `groups.interfaces`. | **Resolved (EDU-017)** | Fixed relative import `'../groups.interfaces'`; verified `nest build` exit 0. |

> **Open P0 / P1 Defects:** **0** in local automated unit, integration, and E2E suites.

---

## 2. Security Validation Checklist

| Control | Verification Status |
|---|---|
| Student/Parent/Tutor/Institution isolation on Enrolments & Groups | **Verified in Automated Tests** |
| Unpublished/draft courses & private calendar events excluded from public APIs | **Verified in Automated Tests** |
| Circular prerequisite & circular parent-group prevention | **Verified in Automated Tests** |
| Published curriculum & course version immutability | **Verified in Automated Tests** |
| Group capacity & `ONE_TO_ONE` enforcement | **Verified in Automated Tests** |
| Live PostgreSQL RLS & concurrent load testing on Staging | **Pending Live DB / Staging Environment** |

---

## 3. Performance & Reliability Benchmark Plan (Staging Target)

| Metric | Target | Measurement Status |
|---|---|---|
| Academic list API P95 | `< 500 ms` | Pending Staging k6/Locust Run |
| Course structure API P95 | `< 700 ms` | Pending Staging k6/Locust Run |
| Enrolment API P95 | `< 800 ms` | Pending Staging k6/Locust Run |
| Concurrent test users | `100` | Pending Staging k6/Locust Run |
| Critical academic API test availability | `99.9%` | Pending Staging Observation |
