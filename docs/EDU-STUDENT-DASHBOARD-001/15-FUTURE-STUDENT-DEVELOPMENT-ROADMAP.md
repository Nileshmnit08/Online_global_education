# 15 — Future Student Portal Development Roadmap

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

*(Sequenced by priority: fix broken functionality and security before adding features; reuse existing components/APIs.)*

---

### Sprint 1: `EDU-STU-DASH-FIX-001` — Broken Link, Header Retry & Dead Code Cleanup
- **Objective:** Fix the `/student/progress` 404 from `AcademicProgressCard`, add a retry button to `StudentDashboardHeader` overview error, forward `AbortSignal` in `useCourseSubjects` / `useTutors()`, and remove the 11 unused legacy components + dead `student/[section]/page.tsx`.
- **Reuse:** `AcademicProgressCard` (`cards.tsx`), `/student/analytics/course-progress`, `StudentDashboardHeader.tsx`.
- **Tests:** Update `e2e/dashboard.spec.ts`, `e2e/dashboard-seeded.spec.ts`, and `e2e/student-seeded.spec.ts` to match current `EDU-STUDENT-DASHBOARD-UI-001` selectors.
- **Acceptance Criteria:** Clicking `Academic Progress` navigates to `/student/analytics/course-progress` (200 OK); header error offers retry; all Vitest + Playwright specs pass.

### Sprint 2: `EDU-STU-SEC-001` — Student Endpoint Role Enforcement & Security Hardening
- **Objective:** Add `@Roles('STUDENT', ...)` to `/students/me/*` controllers (`StudentsController`, `StudyPlannerController`, `LearningDeliveryController`, `AssignmentsController`, `AssessmentsController`, `StudentNotificationsController`, `StudentCertificatesController`), remove hardcoded JWT fallback secrets, and fix `LearningContentService` `scanStatus` trust.
- **Dependencies:** Requires `EDU-ENGINEERING-STANDARD-001.md` / `EDU-ENGINEERING-QA-002.md` gate resolution.
- **Regression Tests:** `student-exposure.spec.ts`, `academic-integrity.db.spec.ts`, `edu024-phase4-e2e.spec.ts`.

### Sprint 3: `EDU-STU-PERF-001` — Dashboard Payload & Index Optimization
- **Objective:** Eliminate `GET /discovery/tutors/search?limit=50` over-fetch by returning `tutorName` on `/learning/courses`, add `summaryOnly` option to `/students/me/attendance`, paginate `StudyPlannerController.getLearningActivity`, and apply `0036_perf002_foreign_key_indexes.PROPOSED.sql`.
- **Performance & Memory Criteria:** Reduce dashboard mount requests and payload size; zero uncancelled requests on fast route switches.

### Sprint 4: `EDU-STU-LIVE-001` — Live Class Media & Storage Integration
- **Objective:** Connect real S3/object storage (`PrivateObjectStorageAdapter` / `AssignmentsService.completeAssignmentUpload`) and `IVideoProviderAdapter` for `/student/live-classes` so students can join embedded classes and upload assignment files end-to-end.
