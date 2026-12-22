# 20 — Development Readiness Report

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Readiness Assessment

| Dimension | Status | Notes |
|---|---|---|
| **Codebase & Architecture Clarity** | **READY** | All 177 frontend routes, 31 backend modules (644 handlers), and 168 Prisma models are mapped. |
| **Build & Unit Test Baseline** | **READY** | `apps/web` (`tsc` + 600 Vitest tests) and `services/api` (`tsc` + 105 non-DB Jest suites) pass cleanly. |
| **Mandatory Engineering Docs Gate** | **BLOCKED** | `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` are missing. |
| **Live DB / E2E Verification** | **NOT TESTED** | 34 `.db.spec.ts` suites and Playwright real-API specs require a live PostgreSQL instance & running server. |

---

## 2. Recommended Development Sequence

1. **Governance Unblock:** Restore or formally waive `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md`.
2. **Security Hardening Sprint (High Priority):**
   - Remove hardcoded JWT fallback secrets in `JwtStrategy` / `IdentityService`.
   - Replace client-supplied `x-institution-id` with server-side institution membership lookup.
   - Remove client-trusted `scanStatus` default `'CLEAN'` in `LearningContentService.completeResourceUpload`.
   - Add `@Roles()` to unprotected `/tutors/me/*` and `/students/me/*` controllers.
3. **Database Performance & Hygiene:** Apply `0036_perf002_foreign_key_indexes.PROPOSED.sql` and reconcile `schema.prisma` indexes.
4. **Tutor Portal Next Micro-Sprints:**
   - Wire Tutor Exam Creation UI (`/tutor/examinations/new`) to existing `AssessmentsController`.
   - Fix `materials.tsx` XHR upload unmount `AbortController` cleanup.
   - Address `TutorAssignmentWizard` `STANDALONE` mode gating if standalone assignments are required.
5. **Student & Parent Polish:** Connect `/parent/examinations` to `AssessmentsService` and remove dead `student/[section]/page.tsx`.
6. **Platform Commercialization (R3):** Implement `payments` / `subscriptions`, S3 storage adapter, and real SMS/FCM adapters.
