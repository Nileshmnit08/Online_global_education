# 09 — API Inventory & Request Flow Mapping

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  
**Total Controller Declarations:** **74** | **Total HTTP Route Handlers:** **644**

---

## 1. Controller Prefix & Endpoint Inventory by Module

All endpoints are served under `/api/v1/...` (declared directly in `@Controller(...)`) and wrapped by `ResponseEnvelopeInterceptor` (`{ data, meta, error }`) and `GlobalExceptionFilter`.

| Module | Controller(s) | Base Route Prefix(es) | Auth / Role Scope | Key Models Accessed | Status |
|---|---|---|---|---|---|
| `identity` | `IdentityController`, `PasswordRecoveryController`, `VerificationController` | `/api/v1/identity`, `/identity/password`, `/identity/verify` | `@Public()` for login/register/refresh/verify/reset; `JwtAuthGuard` for logout/sessions | `User`, `UserSession`, `OtpChallenge`, `UserVerification`, `PasswordResetRequest` | **IMPLEMENTED & VERIFIED** |
| `authorization` | `AuthorizationController` | `/api/v1/authorization` | `JwtAuthGuard` + `@Roles('SUPER_ADMIN', ...)` for role admin; `/me` for authenticated | `Role`, `Permission`, `RolePermission`, `UserRole` | **IMPLEMENTED & VERIFIED** |
| `users` | `UsersController`, `AdminUsersController` | `/api/v1/users`, `/api/v1/admin/users` | `JwtAuthGuard`; admin routes require `user.manage` | `User`, `UserProfile`, `UserPreference`, `UserDocument` | **IMPLEMENTED & VERIFIED** |
| `account-admin` | `AccountAdminController` | `/api/v1/admin/users` | `JwtAuthGuard` + `user.manage` | `User`, `UserRole`, `PasswordResetRequest` | **IMPLEMENTED & VERIFIED** |
| `students` | `StudentsController`, `StudyPlannerController` | `/api/v1/students/me` | `JwtAuthGuard` (scoped to `user.userId`; missing `@Roles('STUDENT')` on some handlers) | `StudentProfile`, `StudentLearningPreference`, `StudentStudyActivity`, `StudentLearningGoal`, `StudentStudySession` | **IMPLEMENTED & VERIFIED** |
| `parents` | `ParentsController`, `ParentAssignmentsController`, `ParentClassesController`, `ParentAcademicRecordController` | `/api/v1/parents`, `/api/v1/parents/me/children` | `JwtAuthGuard` + `ACTIVE` `StudentGuardianRelationship` + `GuardianAccessPermission` | `ParentProfile`, `StudentGuardianRelationship`, `GuardianInvitation`, `GuardianConsent`, `ParentDashboardPreference` | **IMPLEMENTED & VERIFIED** |
| `tutors` | 20 controllers (onboarding, availability, services, discovery, comms, reviews) | `/api/v1/tutors/me`, `/api/v1/discovery/tutors`, `/api/v1/admin/tutors*`, `/api/v1/students/me/*`, `/api/v1/parents/me/*` | `@Public()` for discovery/public reviews; `JwtAuthGuard` for `/me/*` & admin | `TutorProfile`, `TutorSubjectExpertise`, `TutorAvailabilityRule`, `TutorService`, `TutorEnquiry`, `TutorReview` | **IMPLEMENTED & VERIFIED** |
| `tutor-workspace` | `TutorWorkspaceController` | `/api/v1/tutors/me` | `JwtAuthGuard` + `@Roles('TUTOR', 'TEACHER')` | `TutorProfile`, `StudentCourseEnrolment`, `Assignment`, `LiveClass`, `Examination` | **IMPLEMENTED & VERIFIED** |
| `academic` | `AcademicController`, `AdminAcademicController`, `CalendarController`, `AdminCalendarController`, `GroupsController`, `AdminGroupsController` | `/api/v1/academic`, `/api/v1/admin/academic*`, `/api/v1/academic/groups` | `JwtAuthGuard` + `@Roles` on admin | `EducationPathway`, `EducationLevel`, `Subject`, `Course`, `AcademicCalendar`, `AcademicGroup` | **IMPLEMENTED & VERIFIED** |
| `course-admin` | `CourseAdminController`, `TutorCoursesController` | `/api/v1/admin/courses`, `/api/v1/tutors/me/courses` | `JwtAuthGuard` + `@Roles('TUTOR', 'TEACHER')` / Admin | `Course`, `CourseVersion`, `CourseModule`, `CourseLesson` | **IMPLEMENTED — NOT VERIFIED** |
| `course-ai` | `CourseAiController` | `/api/v1/tutors/me/course-ai` | `JwtAuthGuard` + `@Roles('TUTOR', 'TEACHER')` | None (stateless AI generation) | **IMPLEMENTED & VERIFIED** |
| `enrolments` | `EnrolmentController`, `AdminEnrolmentController` | `/api/v1`, `/api/v1/admin/enrolments` | `JwtAuthGuard` | `StudentEnrolment`, `StudentCourseEnrolment`, `EnrolmentRequest` | **IMPLEMENTED & VERIFIED** |
| `learning-content` | `LearningContentController` | `/api/v1` | `JwtAuthGuard` | `LearningResource`, `LearningResourceVersion`, `ContentAccessRule` | **IMPLEMENTED & VERIFIED** |
| `learning-delivery` | `LearningDeliveryController` | `/api/v1/learning` | `JwtAuthGuard` | `StudentCourseProgress`, `StudentModuleProgress`, `StudentLessonProgress` | **IMPLEMENTED & VERIFIED** |
| `assignments` | `AssignmentsController`, `TutorAssignmentsController` | `/api/v1`, `/api/v1/tutors/me/assignments` | `JwtAuthGuard` + `@Roles('TUTOR', 'TEACHER')` on tutor routes | `Assignment`, `AssignmentTarget`, `AssignmentSubmission`, `AssignmentEvaluation` | **IMPLEMENTED & VERIFIED** |
| `assessments` | `AssessmentsController` | `/api/v1` | `JwtAuthGuard` + role/ownership checks | `QuestionBank`, `Question`, `Quiz`, `Examination`, `ExaminationAttempt`, `ExaminationResult` | **IMPLEMENTED & VERIFIED** |
| `classes` | `StudentClassesController`, `TutorClassesController`, `AdminClassesController` | `/api/v1/students/me/classes`, `/api/v1/tutors/me/classes`, `/api/v1/admin/classes` | `JwtAuthGuard` + `@Roles` | `LiveClass`, `LiveClassParticipant`, `LiveClassEvent` | **IMPLEMENTED & VERIFIED** |
| `attendance` | `AttendanceController`, `TutorAttendanceController`, `StudentAttendanceController` | `/api/v1/admin/attendance`, `/api/v1/tutors/me/classes`, `/api/v1/students/me/attendance` | `JwtAuthGuard` + `@Roles` | `AttendanceRecord`, `AttendanceCorrectionAudit` | **IMPLEMENTED & VERIFIED** |
| `certificates` | `StudentCertificatesController`, `CertificateVerificationController`, `AdminCertificatesController` | `/api/v1/students/me`, `/api/v1/certificates`, `/api/v1/admin/certificates` | `@Public()` for `/certificates/verify/:number`; `JwtAuthGuard` otherwise | `Certificate`, `CertificateEvent`, `CourseCertificateRule` | **IMPLEMENTED & VERIFIED** |
| `learning-analytics` | `LearningAnalyticsController` | `/api/v1/analytics` | `JwtAuthGuard` | `AnalyticsStudentSnapshot`, `AnalyticsSubjectSnapshot`, `StudentCourseProgress`, `ExaminationResult` | **IMPLEMENTED & VERIFIED** |
| `notifications` | `StudentNotificationsController`, `AdminAnnouncementsController`, `AdminNotificationsController`, `NotificationJobController` | `/api/v1/students/me`, `/api/v1/admin/announcements`, `/api/v1/admin/notifications`, `/api/v1/internal/notification-job` | `JwtAuthGuard` (secret header for internal job) | `Announcement`, `Notification`, `NotificationPreference`, `UserDeviceToken` | **IMPLEMENTED & VERIFIED** |
| `communications` | `CommunicationsController` | `/api/v1/communications` | `JwtAuthGuard` | `TutorConversation`, `TutorMessage` | **IMPLEMENTED — NOT VERIFIED** |
| `admin-*` (8 modules) | `AdminDashboardController`, `AdminStudentsController`, `AdminParentsController`, `AdminAssignmentsController`, `AdminExaminationsController`, `AdminAcademicReportsController`, `AdminCommunicationsController`, `AdminSettingsController`, `AcademicOversightController` | `/api/v1/admin/*` | `JwtAuthGuard` + `@Roles` + `@RequirePermissions` | Cross-domain Prisma queries | **PARTIALLY VERIFIED** (dashboard/students/assignments/reports/settings/oversight have Jest specs) |

---

## 2. End-to-End Request Flow (Example: Tutor Dashboard)

```mermaid
sequenceDiagram
    participant UI as apps/web (/tutor/dashboard)
    participant Proxy as Next.js Rewrite (/api/v1/*)
    participant Guards as Throttler -> JwtAuth -> Roles -> Permission -> Policy
    participant Ctrl as TutorWorkspaceController
    participant Svc as TutorWorkspaceService
    participant DB as PostgreSQL (Prisma)

    UI->>Proxy: GET /api/v1/tutors/me/dashboard (Bearer JWT)
    Proxy->>Guards: Forward request
    Guards->>Guards: Verify JWT type=access, session active, sv match, role=TUTOR
    Guards->>Ctrl: Authorized @CurrentUser()
    Ctrl->>Svc: getDashboardSummary(user.userId)
    Svc->>DB: Query TutorProfile, Courses, Enrolments, Submissions, LiveClasses
    DB-->>Svc: Rows
    Svc-->>Ctrl: Summary DTO
    Ctrl-->>UI: { data: {...}, meta: { requestId }, error: null }
```

---

## 3. Observed API Risks

- **N+1 Query Risk:** `ParentsService.listLinkedChildren` (`src/modules/parents/parents.service.ts`) queries profile, permissions, and enrolments per child inside `Promise.all`.
- **Missing `@Roles()` on Self-Service Routes:** `TutorAvailabilityController`, `TutorPublicProfileController`, `TutorEnquiriesInboxController`, `TutorReviewsMeController`, `EnrolmentController.createEnrolment`, and several `/students/me/*` controllers rely only on `JwtAuthGuard` without `@Roles(...)`.
- **Client-Supplied `x-institution-id` Header:** `PolicyGuard`, `AdminCalendarController`, `GroupsController`, `AdminGroupsController`, `EnrolmentController`, and `AdminEnrolmentController` read `x-institution-id` from request headers.
