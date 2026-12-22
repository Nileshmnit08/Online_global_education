# 03 — Frontend Component Architecture

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Component Hierarchy

```mermaid
flowchart TD
    Layout["student/layout.tsx (PortalGuard portal='student')"] --> Shell["PortalShell (Sidebar + Topbar + NotificationBell)"]
    Shell --> Page["student/dashboard/page.tsx (THEME CSS vars)"]
    Page --> Comp["StudentComposition (student-dashboard.module.css)"]
    Comp --> Header["StudentDashboardHeader"]
    Comp --> Illus["StudentIllustration (SVG)"]
    Comp --> C1["AcademicProgressCard (DashCard)"]
    Comp --> C2["UpcomingClassesCard (DashCard)"]
    Comp --> C3["RecentActivityCard (DashCard)"]
    Comp --> C4["EnrolledCoursesCard (DashCard)"]
    Comp --> C5["AssignmentsExamsCard (DashCard)"]
    Comp --> C6["AttendanceSummaryCard (DashCard)"]
```

---

## 2. Component Inventory

| Component | Source File | Parent | Data Source | Actions / Nav | Dependencies | Status |
|---|---|---|---|---|---|---|
| `PortalGuard` / `PortalShell` | `src/components/portal-shell.tsx` | `student/layout.tsx` | `useSession()`, `GET /students/me/notifications/unread-count` | Sidebar (14 links), drawer, bell, logout | `useSession`, `useApi`, `useT` | **Verified** |
| `StudentComposition` | `src/components/student/dashboard/StudentComposition.tsx` | `student/dashboard/page.tsx` | None (layout) | None | `student-dashboard.module.css`, `cx` | **Verified** |
| `StudentDashboardHeader` | `src/components/student/dashboard/StudentDashboardHeader.tsx` | `StudentComposition` | `useSession()`, `GET /students/me/dashboard`, `GET /students/me/notifications/unread-count` | Brand, Bell → `/student/notifications`, 4 quick tiles | `useSession`, `useApi`, `Brand`, `lucide-react` | **Verified** (no retry on overview error) |
| `StudentIllustration` | `src/components/student/dashboard/StudentIllustration.tsx` | `StudentComposition` | None (static SVG) | None | Inline `<svg>` | **Verified** |
| `DashCard` | `src/components/parent/dashboard.tsx` *(shared)* | All 6 cards | Props (`title`, `open`, `action`, `children`) | Full-card `<Link>` overlay via `::after` | `useId`, `Link`, `cx` | **Verified** |
| `AcademicProgressCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /learning/courses`, fallback `GET /courses/:id` | Card → `/student/progress` *(404 defect!)*; subject → `/student/courses/:id` or `/student/courses` | `useLearningCourses`, `useCourseSubjects`, `Progress`, `DashCard` | **Broken Link** (`/student/progress` 404) |
| `EnrolledCoursesCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /learning/courses`, `GET /discovery/tutors/search?limit=50` | Card → `/student/courses`; item → `/student/courses/:id`; empty → `/student/explore` | `useLearningCourses`, `useTutorNames`, `Query`, `Progress` | **Verified** |
| `UpcomingClassesCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /students/me/classes?tab=upcoming&limit=3&timezone=...` | Card → `/student/classes?tab=upcoming`; item → `/student/classes/:id`; external Join link | `useApi`, `Query`, `viewerZone` | **Verified** |
| `AssignmentsExamsCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /students/me/assignments`, `GET /students/me/examinations`, `GET /learning/courses` | Card → `/student/assignments`; item → `/student/assignments/:id` or `/student/examinations/:id` | `useAssignments`, `useExaminations`, `Badge`, `workItems` | **Verified** |
| `RecentActivityCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /learning/history`, `/students/me/learning-activity`, `/students/me/assignments`, `/enrolments/me/courses`, `/learning/courses` | Read-only (no navigation) | `useLearningHistory`, `usePlannerActivity`, `useAssignments`, `useCourseEnrolments` | **Verified** |
| `AttendanceSummaryCard` | `src/components/student/dashboard/cards.tsx` | `StudentComposition` | `GET /students/me/attendance?page=1&limit=1` | Card → `/student/analytics/attendance` | `useApi`, `Query`, `attendancePercent`, `ringDash` | **Verified** |

### Unused Legacy Components in `src/components/student/`
`ContinueLearning.tsx`, `EnrolledCourses.tsx`, `LearningProgress.tsx`, `QuickLinks.tsx`, `RecentActivity.tsx`, `StudentOverviewCards.tsx`, `StudentWelcome.tsx`, `UpcomingAssignments.tsx`, `UpcomingClasses.tsx`, `UpcomingExams.tsx`, and `WorkSummary.tsx` are **not imported anywhere in `src/`** (superseded by `src/components/student/dashboard/`).
