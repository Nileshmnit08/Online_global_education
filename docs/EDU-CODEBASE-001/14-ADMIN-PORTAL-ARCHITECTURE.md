# 14 — Admin Portal Architecture

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Admin Authentication & RBAC

- **Entry:** `/admin/login` (`AdminLogin`), guarded by `PortalGuard portal="admin"` (`SUPER_ADMIN`, `OPERATIONS_ADMIN`, `ACADEMIC_ADMIN`, `PLATFORM_ADMIN`).
- **Route-Level RBAC:** `PortalShell` (`apps/web/src/components/portal-shell.tsx`) checks `requiredPermissionForPath(pathname)` (`src/lib/admin-rbac.ts`) against permissions fetched from `GET /api/v1/authorization/me`.
- **Backend Enforcement:** All `/api/v1/admin/*` controllers enforce `@Roles(...)` and/or `@RequirePermissions(...)`; `AdminDashboardController` requires `@Roles('SUPER_ADMIN')` + `dashboard.view`; `AuthorizationService.assertMayManageTarget` blocks privilege escalation above the actor's own role tier.

---

## 2. Admin Capabilities Classification

| Area | Routes (`apps/web/src/app/admin/...`) | Backend Module(s) | Status |
|---|---|---|---|
| **Dashboard** | `/admin/dashboard` | `admin-dashboard`, `academic-oversight` | **IMPLEMENTED & VERIFIED** |
| **User & Role Management** | `/admin/users`, `/admin/settings/administrators`, `/roles`, `/roles/[roleId]` | `users`, `account-admin`, `authorization` | **IMPLEMENTED & VERIFIED** |
| **Tutor Verification & Moderation** | `/admin/tutors`, `/tutors/[tutorId]`, `/admin/users` (tabs) | `tutors` (`AdminTutorsController`, etc.) | **IMPLEMENTED & VERIFIED** (6 legacy files deleted from `apps/admin-web`) |
| **Student & Parent Management** | `/admin/students`, `/students/[studentId]`, `/admin/parents`, `/parents/[id]` | `admin-students`, `admin-parents` | **IMPLEMENTED & VERIFIED** (`admin-students`) / **IMPLEMENTED — NOT VERIFIED** (`admin-parents`) |
| **Course Approval & Academic Catalogue** | `/admin/courses/*`, `/admin/academic-management`, `/admin/content`, `/admin/enrolments`, `/admin/certificates` | `course-admin`, `academic`, `learning-content`, `enrolments`, `certificates` | **IMPLEMENTED & VERIFIED** (except `course-admin` lacks dedicated spec) |
| **Classes & Attendance** | `/admin/classes/*`, `/admin/live-classes`, `/admin/attendance` | `classes`, `attendance` | **IMPLEMENTED & VERIFIED** |
| **Assignments & Examinations Oversight** | `/admin/assignments/*`, `/admin/examinations/*` | `admin-assignments`, `admin-examinations`, `assessments` | **IMPLEMENTED & VERIFIED** (`admin-assignments`) / **IMPLEMENTED — NOT VERIFIED** (`admin-examinations`) |
| **Academic Reports & Performance** | `/admin/academic-reports/*`, `/admin/performance` | `admin-academic-reports`, `learning-analytics` | **IMPLEMENTED & VERIFIED** |
| **Communications** | `/admin/communication`, `/admin/communications/*` | `admin-communications`, `notifications` | **IMPLEMENTED — NOT VERIFIED** |
| **Audit Logs & Settings** | `/admin/settings/*` | `admin-settings`, `authorization` | **IMPLEMENTED & VERIFIED** |
| **Institution Analytics (`/admin/reports`)** | `/admin/reports` (`admin/[section]/page.tsx`) | `learning-analytics` + `@admin/analytics/AdminAnalyticsDashboard` | **PARTIALLY IMPLEMENTED** (requires manual `institutionId` input; no institution list API) |
| **Institutions** | `/admin/institutions` | None | **PLACEHOLDER** (`<Unavailable title="Institutions are not connected yet" />`) |
| **Support Desk** | `/admin/support` | None | **PLACEHOLDER** (`<ComingSoon title="Support desk is not implemented yet" />`) |
| **Financial / Payments** | None | None | **NOT IMPLEMENTED** |
