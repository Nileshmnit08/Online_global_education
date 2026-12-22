# 14 — Known Defects & Gaps (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Functional & Route Defects
1. **Broken Card Link (`AcademicProgressCard` → `/student/progress`):** `apps/web/src/components/student/dashboard/cards.tsx` links the `Academic Progress` card and `Details` button to `/student/progress`, which does not exist (`student/[section]/page.tsx` calls `notFound()`), causing a **404**. Analytics live at `/student/analytics` / `/student/analytics/course-progress`.
2. **Outdated Real-API E2E Specs:** `apps/web/e2e/dashboard-seeded.spec.ts` and the dashboard section of `apps/web/e2e/student-seeded.spec.ts` assert old pre-redesign labels (`Overall Progress`, `Pending Assignments`, `Upcoming Examinations`, `Continue Learning`, `Hello, Demo!`).
3. **11 Unused Legacy Student Dashboard Files:** `ContinueLearning.tsx`, `EnrolledCourses.tsx`, `LearningProgress.tsx`, `QuickLinks.tsx`, `RecentActivity.tsx`, `StudentOverviewCards.tsx`, `StudentWelcome.tsx`, `UpcomingAssignments.tsx`, `UpcomingClasses.tsx`, `UpcomingExams.tsx`, `WorkSummary.tsx` under `src/components/student/` are dead code.
4. **Dead Catch-All Route:** `apps/web/src/app/student/[section]/page.tsx` has `sections = {}` and always calls `notFound()`.
5. **Header Overview Error Lacks Retry:** `StudentDashboardHeader.tsx` shows `'Class details could not be loaded'` without a retry button.
6. **Placeholder Fields in `GET /students/me/dashboard`:** Backend returns `learningProgress: { status: 'NOT_INTEGRATED' }`, `attendance: { status: 'NOT_INTEGRATED' }`, and `announcements: []`.
7. **Assignment Upload Completion Blocked:** `AssignmentsService.completeAssignmentUpload` throws `ConflictException` until real object storage is wired.

## 2. Security, Performance & Governance Gaps
- **Missing Mandatory Standards:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` are missing.
- **Security:** Hardcoded JWT fallback secrets (`JwtStrategy`, `IdentityService`), missing `@Roles('STUDENT')` on several `/students/me/*` controllers, client-trusted `scanStatus` in `LearningContentService`, ephemeral `STORAGE_SIGNING_SECRET` fallback.
- **Performance:** `GET /discovery/tutors/search?limit=50` over-fetches just for tutor names; missing `AbortSignal` forwarding in `useCourseSubjects` & `useTutors()`; 85 missing FK indexes in `schema.prisma`.
