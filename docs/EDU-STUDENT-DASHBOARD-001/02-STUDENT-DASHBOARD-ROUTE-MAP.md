# 02 — Student Dashboard Route Map (`apps/web`)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Dashboard Entry & Legacy Redirects

| Route URL | Source File (`apps/web/src/app/...`) | Behavior / Guard | Status |
|---|---|---|---|
| `/student/dashboard` | `student/dashboard/page.tsx` | Wrapped by `student/layout.tsx` (`PortalGuard portal="student"`, role `STUDENT`). Renders `<StudentComposition />`. | **IMPLEMENTED AND VERIFIED** (unit + mocked E2E) |
| `/dashboard` | `dashboard/page.tsx` | Server `redirect('/student/dashboard')` | **IMPLEMENTED, NOT VERIFIED** |
| `/dashboard/my-courses` | `dashboard/my-courses/page.tsx` | Server `redirect('/student/courses')` | **IMPLEMENTED, NOT VERIFIED** |
| `/dashboard/courses/[courseId]/learn` | `dashboard/courses/[courseId]/learn/page.tsx` | Server `redirect('/student/courses/:courseId/learn')` | **IMPLEMENTED, NOT VERIFIED** |

---

## 2. Student Portal Routes Linked from Dashboard & Sidebar (`NAV.student`)

| Route URL | Source File | Linked From | Status |
|---|---|---|---|
| `/student/courses` | `student/courses/page.tsx` | Header `My Courses`, `EnrolledCoursesCard`, Sidebar | **IMPLEMENTED AND VERIFIED** |
| `/student/courses/[courseId]` | `student/courses/[courseId]/page.tsx` | `EnrolledCoursesCard` items, `AcademicProgressCard` single-course subject | **IMPLEMENTED AND VERIFIED** |
| `/student/explore` | `student/explore/page.tsx` | `EnrolledCoursesCard` empty CTA, Sidebar | **IMPLEMENTED AND VERIFIED** |
| `/student/assignments` | `student/assignments/page.tsx` | Header `Assignments`, `AssignmentsExamsCard` View All, Sidebar | **IMPLEMENTED AND VERIFIED** |
| `/student/assignments/[assignmentId]` | `student/assignments/[assignmentId]/page.tsx` | `AssignmentsExamsCard` assignment items | **IMPLEMENTED AND VERIFIED** |
| `/student/examinations` | `student/examinations/page.tsx` | Sidebar | **IMPLEMENTED AND VERIFIED** |
| `/student/examinations/[examId]` | `student/examinations/[examId]/page.tsx` | `AssignmentsExamsCard` exam items | **IMPLEMENTED AND VERIFIED** |
| `/student/classes` (`?tab=upcoming`) | `student/classes/page.tsx` | `UpcomingClassesCard` View All, Sidebar | **IMPLEMENTED AND VERIFIED** |
| `/student/classes/[id]` | `student/classes/[id]/page.tsx` | `UpcomingClassesCard` class items | **IMPLEMENTED AND VERIFIED** |
| `/student/live-classes` | `student/live-classes/page.tsx` | Sidebar | **PARTIALLY IMPLEMENTED** (external link only) |
| `/student/progress` *(Note)* | **Check:** `/student/analytics` exists; `/student/progress` is linked by `AcademicProgressCard` | `AcademicProgressCard` card/Details link (`href: '/student/progress'`) | **BROKEN / 404** (no `student/progress/page.tsx`; `student/[section]/page.tsx` always calls `notFound()`) |
| `/student/analytics/attendance` | `student/analytics/attendance/page.tsx` | `AttendanceSummaryCard` card/Details link | **IMPLEMENTED AND VERIFIED** |
| `/student/certificates`, `/achievements`, `/analytics`, `/messages`, `/notifications`, `/profile`, `/settings` | `student/*` | Sidebar & Header (`NotificationBell`, `Profile`) | **IMPLEMENTED AND VERIFIED** |
| `/student/[section]` | `student/[section]/page.tsx` | Dynamic catch-all (`sections = {}`) | **DEAD ROUTE** (always calls `notFound()`) |

> **Critical Route Defect Found:** `AcademicProgressCard` in `apps/web/src/components/student/dashboard/cards.tsx` links to `/student/progress`, which does **not** exist under `apps/web/src/app/student/` (analytics live at `/student/analytics` and `/student/analytics/course-progress`). Because `student/[section]/page.tsx` has an empty `sections` map and calls `notFound()`, clicking the `Academic Progress` card or `Details` link results in a **404**!
