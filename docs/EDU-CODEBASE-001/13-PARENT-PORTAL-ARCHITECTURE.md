# 13 — Parent Portal Architecture

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Parent Portal Capabilities & Status

| Feature Area | Frontend Route (`apps/web/src/app/parent/...`) | Backend Controller(s) | Status |
|---|---|---|---|
| **Parent Dashboard** | `/parent/dashboard` (radial `Panels` with on-demand `usePanels()` + `LazyWhenVisible` `ChildDetails`) | `ParentsController` (`GET /api/v1/parents/dashboard?sections=...`), `ParentAcademicRecordController`, `LearningAnalyticsController` | **IMPLEMENTED & VERIFIED** |
| **Family & Child Linking** | `/parent/children` (`ParentFamilyDashboard`) | `ParentsController` (invitations, relationships, consents, permissions) | **IMPLEMENTED & VERIFIED** |
| **Progress Monitoring** | `/parent/progress` (`ParentMonitoringDashboard`), `/parent/reports` (`ParentReportCardsPage`) | `ParentsController`, `ParentAcademicRecordController` | **IMPLEMENTED & VERIFIED** |
| **Assignments** | `/parent/assignments` (`ParentAssignmentsPage`) | `ParentAssignmentsController` | **IMPLEMENTED & VERIFIED** |
| **Live Classes** | `/parent/live-classes` (`ParentClassesPage`) | `ParentClassesController` | **IMPLEMENTED & VERIFIED** |
| **Notifications & Settings** | `/parent/notifications`, `/parent/settings` | `ParentsController`, `UsersController` | **IMPLEMENTED & VERIFIED** |
| **Examinations** | `/parent/examinations` (`parent/[section]/page.tsx`) | None (`<Unavailable title="Children’s examinations are not connected yet" />`) | **PLACEHOLDER** |

---

## 2. Backend Permission & Isolation Verification

- **Server-Side Enforcement:** `ParentsService`, `ParentMonitoringService`, `ParentAcademicRecordController`, `ParentAssignmentsController`, and `ParentClassesController` all verify an `ACTIVE` `StudentGuardianRelationship` for `(parentUserId, studentId)` and check granular `GuardianPermissionCode`s (`VIEW_PROFILE`, `VIEW_ENROLMENT`, `VIEW_ATTENDANCE`, `VIEW_ASSIGNMENTS`, `VIEW_RESULTS`, etc.) before returning child data.
- **Confirmed Medium Finding:** `ParentsService.createInvitation` (`services/api/src/modules/parents/parents.service.ts:207-214`) returns `{ dispatched: true }` if the student does not exist, vs `{ invitationId, expiresAt, invitationToken: rawToken }` if the student exists (student enumeration + raw token leak to inviter, though acceptance still requires `invitation.studentId === actorUserId`).
- **Performance Note:** `ParentsService.listLinkedChildren` performs per-child queries in `Promise.all` (minor N+1 pattern).
