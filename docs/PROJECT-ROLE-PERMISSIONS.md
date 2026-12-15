# Online Global Education — User Roles & Permissions

## 1. System Roles Overview

Seeded in `infra/database/migrations/0006_edu010_rbac_permissions.sql` (11 system roles) and enforced server-side via `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`, and `PolicyGuard`. Frontend routing is governed by `apps/web/src/lib/access.ts` and `apps/web/src/components/portal-shell.tsx` (`PortalGuard`).

| Role Code | Frontend Portal | Self-Registerable? | Notes |
|---|---|---|---|
| `SUPER_ADMIN` | `/admin` | No | Receives wildcard `['*']` in `PermissionGuard`; manages roles, permissions, users, credentials. |
| `PLATFORM_ADMIN` | `/admin` | No | Shares `/admin` portal with `SUPER_ADMIN`; restricted from `SUPER_ADMIN`-only role mutations and `AccountAdmin` `SUPER_ADMIN` targeting. |
| `STUDENT` | `/student` | Yes | Full learning, enrolment, assignments, exams, classes, certificates, study planner. |
| `PARENT` | `/parent` | Yes | Linked child monitoring (profile, progress, assignments, classes) gated by `ACTIVE` link + granular `GuardianAccessPermission`. |
| `TUTOR` | `/tutor` | Yes | Onboarding, availability, teaching services, assigned courses, grading, classes, reviews. |
| `TEACHER` | None dedicated | No | Accepted alongside `TUTOR` on backend `@Roles('TUTOR', 'TEACHER', ...)` routes. |
| `ACADEMIC_MANAGER` | None dedicated | No | Accepted on backend academic/tutor-review/enrolment/analytics endpoints. |
| `CONTENT_MANAGER` | None dedicated | No | Accepted on backend question-bank & learning-content review/publish endpoints. |
| `INSTITUTION_ADMIN` | None | No | Accepted on some backend endpoints, but Institution Portal is **not implemented** in `apps/web`. |
| `FINANCE_ADMIN` | None | No | Seeded in SQL; no dedicated frontend/billing routes implemented. |
| `SUPPORT_AGENT` | None | No | Accepted on tutor-communication moderation & review-moderation endpoints. |

---

## 2. Role-by-Role Breakdown

### A. Super Admin (`SUPER_ADMIN`)
- **Pages:** All `/admin/*` pages (`/admin/dashboard`, `/admin/courses`, `/admin/enrolments`, `/admin/students`, `/admin/tutors`, `/admin/classes`, `/admin/performance`, `/admin/certificates`, `/admin/communication`, `/admin/users`, `/admin/content`, `/admin/reports`, `/admin/settings`).
- **Features:** Full platform administration, user creation/invitation/password reset/session revocation (`AccountAdminController`), role & permission CRUD (`AuthorizationController`), and all Admin features.
- **API Endpoints:** All `@Roles('SUPER_ADMIN')` routes (`POST/PUT/DELETE /api/v1/authorization/roles*`, `PUT /roles/:id/permissions`, `AccountAdminController`, `AdminCertificatesController`, `AdminClassesController`, `CourseAdminController`, `AdminNotificationsController`).
- **DB Relationships:** `User` -> `UserRole` (`role.code = 'SUPER_ADMIN'`), `AuthorizationAuditLog`, `AdminProfile`.
- **Permissions:** Wildcard `['*']` in `PermissionGuard`.
- **Missing / Risks:** No separate `/super-admin` UI route; shares `/admin` with `PLATFORM_ADMIN` (role-gated actions are hidden/enforced per endpoint).

### B. Admin (`PLATFORM_ADMIN`)
- **Pages:** Same `/admin/*` portal as `SUPER_ADMIN` (`/admin/institutions` renders `<Unavailable />`; `/admin/live-classes` renders `<LiveClassesSoon />`).
- **Features:** Course CMS & curriculum creation/publishing, tutor verification/service/publication approval, student & tutor oversight, enrolment management, class rescheduling/cancellation, certificate issuance rules & revocation, announcements.
- **API Endpoints:** `@RequirePermissions('user.manage'|'academic.manage'|'academic.publish'|'group.manage'|'enrolment.manage'|'enrolment.approve')` and `@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', ...)`.
- **Missing / Risks:** Institution management (`/admin/institutions`) is unimplemented; `AccountAdminController` & `UsersController` share `api/v1/admin/users` prefix cleanly across non-overlapping routes.

### C. Tutor (`TUTOR`)
- **Pages:** `/tutor/dashboard`, `/tutor/courses`, `/tutor/courses/[courseId]/{curriculum,materials,preview,students}`, `/tutor/students`, `/tutor/students/[studentId]/*`, `/tutor/classes/{create,upcoming,history,calendar,[classId],[classId]/manage}`, `/tutor/availability`, `/tutor/assignments/*`, `/tutor/submissions/*`, `/tutor/evaluations/*`, `/tutor/performance/*`, `/tutor/reviews/*`, `/tutor/messages`, `/tutor/notifications`, `/tutor/profile/*`, `/tutor/settings/*`, `/tutor/live-classes` (Coming Soon), `/tutor/earnings` (disabled).
- **Features:** Onboarding/verification, availability & leave, teaching services & pricing, assigned course content/assignments/exams/grading, class scheduling & meeting-link management, student roster & progress, review responses/disputes.
- **API Endpoints:** `/api/v1/tutors/me/*`, `/api/v1/tutor-consultations/*`, `/api/v1/courses/*` (assigned), `/api/v1/assignments/*`, `/api/v1/question-banks/*`, `/api/v1/quizzes/*`, `/api/v1/examinations/*`, `/api/v1/analytics/tutors/me/*`, `/api/v1/learning/tutor/*`.
- **DB Relationships:** `User` -> `TutorProfile` -> `TutorCategoryAssignment`, `TutorQualification`, `TutorExperience`, `TutorSubjectExpertise`, `TutorLanguage`, `TutorDocument`, `TutorAvailabilityRule`, `TutorService`, `LiveClass`, `GroupInstructor`.
- **Missing / Risks:** Live video classroom (`live-classes`) and earnings (`earnings`) are unimplemented; `completeResourceUpload` in `LearningContentService` accepts client-supplied `scanStatus`.

### D. Student (`STUDENT`)
- **Pages:** `/student/dashboard`, `/student/explore/*`, `/student/courses/*`, `/student/learning/[contentId]`, `/student/assignments/*`, `/student/submissions/*`, `/student/examinations/*`, `/student/classes/*`, `/student/achievements`, `/student/certificates/*`, `/student/analytics/*`, `/student/messages`, `/student/notifications`, `/student/profile/*`, `/student/settings/*`, `/student/live-classes` (Coming Soon).
- **Features:** Course browsing & enrolment, lesson player & heartbeat progress, assignments & file metadata/answers, timed exams & results, class booking/rescheduling/cancellation, certificates & achievements, study planner, analytics, tutor enquiries & reviews.
- **API Endpoints:** `/api/v1/students/me/*`, `/api/v1/enrolments/*`, `/api/v1/learning/*`, `/api/v1/assignments/*`, `/api/v1/examinations/*`, `/api/v1/analytics/students/me/*`, `/api/v1/certificates/*`.
- **DB Relationships:** `User` -> `StudentProfile`, `StudentEnrolment`, `StudentCourseEnrolment`, `AssignmentSubmission`, `ExaminationAttempt`, `ExaminationResult`, `StudentCourseProgress`, `StudentLessonProgress`, `Certificate`, `LiveClassParticipant`.
- **Missing / Risks:** Real file upload storage for assignment attachments is blocked (`completeAssignmentUpload` returns `409`); live classroom video is unimplemented.

### E. Parent / Guardian (`PARENT`)
- **Pages:** `/parent/dashboard`, `/parent/children`, `/parent/progress`, `/parent/assignments`, `/parent/live-classes` (active scheduled classes view), `/parent/settings`, `/parent/examinations` (`Unavailable`), `/parent/reports` (`ComingSoon`).
- **Features:** Parent profile, child invitation/linking & consent management, granular child permissions, child overview/progress/assignments/scheduled classes, tutor enquiries & reviews on behalf of child.
- **API Endpoints:** `/api/v1/parents/me/*`, `/api/v1/analytics/parents/me/*`, `/api/v1/learning/parent/*`.
- **DB Relationships:** `User` -> `ParentProfile`, `StudentGuardianRelationship` (`studentId`, `guardianUserId`), `GuardianInvitation`, `GuardianConsent`, `GuardianAccessPermission`.
- **Permissions:** Enforced via `accessStatus === 'ACTIVE'` + explicit permission checks (`VIEW_ASSIGNMENTS`, `VIEW_ATTENDANCE`, `VIEW_RESULTS`, `VIEW_ENROLMENT`, `VIEW_LEARNING_PROGRESS`).
- **Missing / Risks:** Parent examinations (`/parent/examinations`) and parent reports (`/parent/reports`) are placeholders.

### F. School / Institution (`INSTITUTION_ADMIN`)
- **Pages:** None. `/admin/institutions` displays `<Unavailable />`.
- **API Endpoints:** `institutionId` parameter exists on selected academic/analytics/enrolment/group endpoints.
- **Missing / Risks:** **Security Finding:** `EnrolmentService`, `GroupsService`, `AdminCalendarController`, and `PolicyGuard` trust the client-supplied `x-institution-id` header without verifying DB membership for `INSTITUTION_ADMIN` / `ACADEMIC_MANAGER`.
