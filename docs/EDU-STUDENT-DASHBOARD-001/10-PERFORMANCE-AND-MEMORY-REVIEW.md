# 10 — Performance & Memory Review (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

*(All findings below are code-level observations; live production timing was not measured due to the Chrome `DevToolsActivePort` blocker.)*

---

## 1. Frontend Performance & Memory (`apps/web`)

- **Request Deduplication (Good):** `useApi` keys by `[user?.id, path]`, so `/students/me/notifications/unread-count`, `/learning/courses`, and `/students/me/assignments` are each fetched once despite being consumed by multiple cards/components.
- **No Uncleaned Listeners or Timers (Good):** `PortalShell`'s `Escape` `keydown` listener and `SessionProvider`'s refresh `setTimeout` are properly cleaned up on unmount. `StudentIllustration` is an inline SVG (zero external image requests).
- **Layout Shift Mitigation (Good):** `LoadingState` uses `min-h-32` skeleton; `StudentDashboardHeader` uses `min-h-5` on the context line.
- **Observed Minor Issues:**
  1. **Refetch Pressure:** 6 dashboard hooks specify `refetchOnMount: 'always'`, triggering 8+ parallel API requests on every navigation back to `/student/dashboard`.
  2. **Over-fetching:** `GET /discovery/tutors/search?limit=50` fetches 50 full tutor cards just to resolve tutor names; `GET /students/me/attendance?page=1&limit=1` fetches an attendance row only for `summary`; `GET /students/me/dashboard` returns static `NOT_INTEGRATED` placeholders.
  3. **Missing `AbortSignal` Forwarding:** `useQueries` fallback in `useCourseSubjects` and `useTutors()` call `api(...)` without passing React Query's `{ signal }`.

## 2. Backend & Database Performance (`services/api`)

- **Unpaginated Queries:** `StudyPlannerController.getLearningActivity`, `AssignmentsController.listStudentAssignments`, and `AssessmentsController.listStudentExaminations` return unpaginated arrays.
- **N+1 Query Risk:** `LearningDeliveryService.getCourseOutline` and `recalculateAggregates` query `listLessonsByModule` per module; `StudentsService.getAcademicContexts` resolves pathway/level names via `Promise.all` per unique ID.
- **Missing FK Indexes:** `AssignmentSubmission.assignmentId`, `ExaminationAttempt.examinationId`, `LiveClassParticipant.liveClassId`, `UserRole.userId`, and `UserSession.userId` lack `@@index` in `schema.prisma` (`0036_perf002_foreign_key_indexes.PROPOSED.sql` not yet applied).
