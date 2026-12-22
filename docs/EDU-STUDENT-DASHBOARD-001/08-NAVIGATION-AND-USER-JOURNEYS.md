# 08 — Navigation & User Journeys

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Student Navigation Surfaces

1. **Sidebar (`NAV.student` in `apps/web/src/lib/nav.ts`):** 14 items (`Dashboard`, `My Courses`, `Explore`, `Assignments`, `Examinations`, `Classes`, `Live Classes`, `Certificates`, `Achievements`, `Analytics`, `Messages`, `Notifications`, `Profile`, `Settings`).
2. **Header Quick-Nav (`StudentDashboardHeader.tsx`):** 4 tiles (`Overview` → `/student/dashboard`, `My Courses` → `/student/courses`, `Assignments` → `/student/assignments`, `Profile` → `/student/profile`) + `NotificationBell` → `/student/notifications`.
3. **Dashboard Card Journeys:**
   - **Academic Progress:** Click card / `Details` → `/student/progress` *(currently 404; should be `/student/analytics` or `/student/analytics/course-progress`)*; click subject → `/student/courses/:id` (1 course) or `/student/courses` (>1 course).
   - **Learning Information:** Click card / `My Courses` → `/student/courses`; click course → `/student/courses/:id`; empty state → `/student/explore`.
   - **Upcoming Classes:** Click card / `View All` → `/student/classes?tab=upcoming`; click class → `/student/classes/:id`; click `Join` (when `canJoin && meetingUrl`) → external meeting tab (`noopener noreferrer`).
   - **Assignments & Exams:** Click card / `View All` → `/student/assignments`; click assignment → `/student/assignments/:id`; click exam → `/student/examinations/:id`.
   - **Attendance:** Click card / `Details` → `/student/analytics/attendance`.
   - **Recent Activity:** Read-only feed (no click targets).
4. **Session & History Preservation:** Next.js `<Link>` client-side navigation preserves in-memory `accessToken` in `src/lib/api.ts` and React Query cache; browser Back button works across all Next.js routes. Note that fullscreen exam attempt (`/student/examinations/:id/attempt`) hides `PortalShell` chrome.
