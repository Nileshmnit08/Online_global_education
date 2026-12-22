# 04 — Frontend Data Flow & Caching Strategy

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Request & Caching Pipeline

- **QueryClient Defaults (`src/app/providers.tsx`):** `staleTime: 30_000` (30s), `retry: 1` (skips retry on `TIMEOUT` or `4xx` `ApiError`).
- **Keying (`src/components/query.tsx`):** `useApi<T>(path, options)` keys every query by `[user?.id, path]`, preventing cross-user cache leakage on account switch, and passes React Query's `AbortSignal` into `api<T>(path, { signal })` (25s timeout via `AbortSignal.any`).
- **Token Management (`src/lib/session.tsx` & `src/lib/api.ts`):**
  - Access JWT stored in module memory; refresh token in HttpOnly cookie (`POST /api/v1/identity/refresh`).
  - Proactive refresh `setTimeout` (`expiresInSeconds - 60`s); reactive `401` retry serialized via `navigator.locks.request('edu-token-refresh', ...)`.
  - Logout clears `edu.session` from `localStorage` and calls `queryClient.clear()`.

---

## 2. Dashboard Mount Network Requests

When `/student/dashboard` mounts, **10 distinct `GET` endpoints** are queried (deduplicated by React Query across widgets):

1. `GET /api/v1/users/me/profile` (`SessionProvider`)
2. `GET /api/v1/students/me/notifications/unread-count` (`PortalShell` + `StudentDashboardHeader`, **deduplicated**)
3. `GET /api/v1/students/me/dashboard` (`StudentDashboardHeader`)
4. `GET /api/v1/learning/courses` (`AcademicProgressCard`, `EnrolledCoursesCard`, `AssignmentsExamsCard`, `RecentActivityCard`, **deduplicated**, `refetchOnMount: 'always'`)
5. `GET /api/v1/discovery/tutors/search?limit=50` (`EnrolledCoursesCard`, `staleTime: 5m`)
6. `GET /api/v1/students/me/classes?tab=upcoming&limit=3&timezone=...` (`UpcomingClassesCard`, `refetchOnMount: 'always'`)
7. `GET /api/v1/students/me/assignments` (`AssignmentsExamsCard` + `RecentActivityCard`, **deduplicated**, `refetchOnMount: 'always'`)
8. `GET /api/v1/students/me/examinations` (`AssignmentsExamsCard`, `refetchOnMount: 'always'`)
9. `GET /api/v1/learning/history` (`RecentActivityCard`, `refetchOnMount: 'always'`)
10. `GET /api/v1/students/me/learning-activity` (`RecentActivityCard`, `refetchOnMount: 'always'`)
11. `GET /api/v1/enrolments/me/courses` (`RecentActivityCard`, `refetchOnMount: 'always'`)
12. `GET /api/v1/students/me/attendance?page=1&limit=1` (`AttendanceSummaryCard`)
*(Plus conditional fallback `GET /api/v1/courses/:id` via `useQueries` only if `subjectName === undefined` on a course in `/learning/courses`.)*

---

## 3. Data-Flow Issues Observed

- **Unused Payload Fields (Over-fetching):**
  - `GET /students/me/dashboard` returns `learningProgress: { status: 'NOT_INTEGRATED' }`, `attendance: { status: 'NOT_INTEGRATED' }`, and `announcements: []`, while `StudentDashboardHeader` only reads `activeContext.educationLevelName` and `activeContext.pathwayName`.
  - `GET /students/me/attendance?page=1&limit=1` fetches 1 attendance item solely to read `summary`; the item itself is discarded.
  - `GET /discovery/tutors/search?limit=50` fetches up to 50 full tutor discovery cards just to build a `tutorId -> name` map for `EnrolledCoursesCard`.
- **Missing `AbortSignal` Forwarding:** `useQueries` fallback in `useCourseSubjects` and `useTutors()` call `api(...)` without passing React Query's `{ signal }`.
- **Missing Retry on Header:** `StudentDashboardHeader` displays `'Class details could not be loaded'` on `overview.isError` without a retry button.
