# EDU-021 — Parent Dashboard, Student Monitoring & Academic Progress Overview Report

**Sprint:** EDU-021  
**Module:** `services/api/src/modules/parents/monitoring/`  
**Migration:** [0015_edu021_parent_dashboard_monitoring.sql](../../infra/database/migrations/0015_edu021_parent_dashboard_monitoring.sql)

---

## 1. REST Endpoints (`/api/v1/parents/me/*`)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/parents/me/dashboard` | Active guardian + per-section permissions | Centralised parent dashboard home |
| `GET` | `/api/v1/parents/me/children/:id/overview` | `VIEW_PROFILE` or `VIEW_ENROLMENT` | Child academic overview & contexts |
| `GET` | `/api/v1/parents/me/children/:id/attendance` | `VIEW_ATTENDANCE` | Attendance summary & history |
| `GET` | `/api/v1/parents/me/children/:id/assignments` | `VIEW_ASSIGNMENTS` | Assignment summary & due dates |
| `GET` | `/api/v1/parents/me/children/:id/results` | `VIEW_RESULTS` | Published examination results only |
| `GET` | `/api/v1/parents/me/children/:id/progress` | `VIEW_PROGRESS` | Per-course learning progress |
| `GET` | `/api/v1/parents/me/children/:id/calendar` | `VIEW_ENROLMENT` | Upcoming calendar events & classes |
| `GET` | `/api/v1/parents/me/children/:id/notifications` | `RECEIVE_NOTIFICATIONS` | Child-related notifications |
| `PUT` | `/api/v1/parents/me/dashboard-preferences` | Active guardian | Persist default child & academic context |

---

## 2. Monitoring Providers & Security Controls

- **Provider Interfaces:** `AttendanceSummaryProvider`, `AssignmentSummaryProvider`, `AssessmentSummaryProvider`, `LearningProgressProvider`, `AcademicCalendarProvider` (backed by `ICalendarRepository`), and `ClassScheduleProvider`.
- **No Fabricated Data:** Unintegrated providers return `integrationStatus: 'NOT_INTEGRATED'` with `null` counts/percentages and empty lists.
- **Unpublished Results Protection:** `ParentMonitoringService` defensively filters `isPublished === true` so unpublished marks or private tutor notes are never returned.
- **Access Audit Logging:** Every monitoring read records an entry in `parent_dashboard_access_logs`.
- **Pending Live Verification:** Applying `0015_edu021_parent_dashboard_monitoring.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending until database connectivity is configured.
