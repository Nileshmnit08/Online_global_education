# 06 — Backend Module Inventory (`services/api/src/modules`)

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  
**Total Modules:** **31**

---

| # | Module | Directory | Controllers | Imports (Modules) | Exports (Key Symbols) | Status |
|---|---|---|---|---|---|---|
| 1 | `academic` | `src/modules/academic` | `AcademicController`, `AdminAcademicController`, `CalendarController`, `AdminCalendarController`, `GroupsController`, `AdminGroupsController` | `IdentityModule`, `AuthorizationModule` | `AcademicService`, `AcademicValidationService`, `CourseContentService`, `CalendarService`, `GroupsService`, repo tokens | **IMPLEMENTED & VERIFIED** |
| 2 | `academic-oversight` | `src/modules/academic-oversight` | `AcademicOversightController` | None | None | **IMPLEMENTED & VERIFIED** |
| 3 | `account-admin` | `src/modules/account-admin` | `AccountAdminController` | `AuthorizationModule`, `PasswordRecoveryModule`, `UsersModule` | None | **IMPLEMENTED & VERIFIED** |
| 4 | `admin-academic-reports` | `src/modules/admin-academic-reports` | `AdminAcademicReportsController` | `DatabaseModule`, `AuthorizationModule` | `AdminAcademicReportsService` | **IMPLEMENTED & VERIFIED** |
| 5 | `admin-assignments` | `src/modules/admin-assignments` | `AdminAssignmentsController` | `DatabaseModule`, `AuthorizationModule` | `AdminAssignmentsService` | **IMPLEMENTED & VERIFIED** |
| 6 | `admin-communications` | `src/modules/admin-communications` | `AdminCommunicationsController` | `DatabaseModule`, `AuthorizationModule`, `NotificationsModule` | `AdminCommunicationsService` | **IMPLEMENTED — NOT VERIFIED** |
| 7 | `admin-dashboard` | `src/modules/admin-dashboard` | `AdminDashboardController` | `DatabaseModule` | `AdminDashboardService` | **IMPLEMENTED & VERIFIED** |
| 8 | `admin-examinations` | `src/modules/admin-examinations` | `AdminExaminationsController` | `DatabaseModule`, `AuthorizationModule`, `AssessmentsModule` | `AdminExaminationsService` | **IMPLEMENTED — NOT VERIFIED** |
| 9 | `admin-parents` | `src/modules/admin-parents` | `AdminParentsController` | `DatabaseModule`, `AuthorizationModule` | `AdminParentsService` | **IMPLEMENTED — NOT VERIFIED** |
| 10 | `admin-settings` | `src/modules/admin-settings` | `AdminSettingsController` | `DatabaseModule`, `AuthorizationModule` | `AdminSettingsService` | **IMPLEMENTED & VERIFIED** |
| 11 | `admin-students` | `src/modules/admin-students` | `AdminStudentsController` | `DatabaseModule`, `AuthorizationModule` | `AdminStudentsService` | **IMPLEMENTED & VERIFIED** |
| 12 | `assessments` | `src/modules/assessments` | `AssessmentsController` | `LearningContentModule` | `AssessmentsService`, `ASSESSMENTS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 13 | `assignments` | `src/modules/assignments` | `AssignmentsController`, `TutorAssignmentsController` | `LearningContentModule` | `AssignmentsService`, `ASSIGNMENTS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 14 | `attendance` | `src/modules/attendance` | `AttendanceController`, `TutorAttendanceController`, `StudentAttendanceController` | `DatabaseModule`, `AuthorizationModule` | `AttendanceService` | **IMPLEMENTED & VERIFIED** |
| 15 | `authorization` | `src/modules/authorization` | `AuthorizationController` | None | `PermissionService`, `RoleService`, `AuthorizationService`, `ResourcePolicyEvaluator`, guards | **IMPLEMENTED & VERIFIED** |
| 16 | `certificates` | `src/modules/certificates` | `StudentCertificatesController`, `CertificateVerificationController`, `AdminCertificatesController` | None | None | **IMPLEMENTED & VERIFIED** |
| 17 | `classes` | `src/modules/classes` | `StudentClassesController`, `TutorClassesController`, `AdminClassesController` | `TutorsModule`, `NotificationsModule` | None | **IMPLEMENTED & VERIFIED** |
| 18 | `communications` | `src/modules/communications` | `CommunicationsController` | None | None | **IMPLEMENTED — NOT VERIFIED** |
| 19 | `course-admin` | `src/modules/course-admin` | `CourseAdminController`, `TutorCoursesController` | `AcademicModule` | None | **IMPLEMENTED — NOT VERIFIED** |
| 20 | `course-ai` | `src/modules/course-ai` | `CourseAiController` | None | None | **IMPLEMENTED & VERIFIED** (stub/provider tests pass) |
| 21 | `enrolments` | `src/modules/enrolments` | `EnrolmentController`, `AdminEnrolmentController` | `IdentityModule`, `AuthorizationModule`, `AcademicModule` | `EnrolmentService`, `EnrolmentValidationService`, `ENROLMENT_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 22 | `identity` | `src/modules/identity` (+ `password-recovery`, `verification`) | `IdentityController`, `PasswordRecoveryController`, `VerificationController` | `ConfigModule`, `PassportModule`, `JwtModule`, `VerificationModule`, `PasswordRecoveryModule` | `IdentityService`, `JwtAuthGuard`, `RolesGuard`, `IDENTITY_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 23 | `learning-analytics` | `src/modules/learning-analytics` | `LearningAnalyticsController` | `LearningDeliveryModule` | `LearningAnalyticsService`, `LEARNING_ANALYTICS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 24 | `learning-content` | `src/modules/learning-content` | `LearningContentController` | None | `LearningContentService`, `LEARNING_CONTENT_REPOSITORY`, `PrivateObjectStorageAdapter` | **IMPLEMENTED & VERIFIED** |
| 25 | `learning-delivery` | `src/modules/learning-delivery` | `LearningDeliveryController` | `LearningContentModule` | `LearningDeliveryService`, `LEARNING_DELIVERY_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 26 | `notifications` | `src/modules/notifications` | `StudentNotificationsController`, `AdminAnnouncementsController`, `AdminNotificationsController`, `NotificationJobController` | `IdentityModule`, `AuthorizationModule`, `AcademicModule`, `EnrolmentModule` | `NotificationsService`, `NotificationMonitorService`, `NOTIFICATIONS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 27 | `parents` | `src/modules/parents` | `ParentsController`, `ParentAssignmentsController`, `ParentClassesController`, `ParentAcademicRecordController` | `IdentityModule`, `AuthorizationModule`, `UsersModule`, `AcademicModule`, `EnrolmentModule`, `AssignmentsModule`, `LearningContentModule` | `ParentsService`, `ParentMonitoringService`, `PARENTS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 28 | `students` | `src/modules/students` | `StudentsController`, `StudyPlannerController` | `IdentityModule`, `AuthorizationModule`, `UsersModule`, `AcademicModule`, `EnrolmentModule` | `StudentsService`, `StudyPlannerService`, `STUDENTS_REPOSITORY`, `STUDY_PLANNER_REPOSITORY` | **IMPLEMENTED & VERIFIED** |
| 29 | `tutor-workspace` | `src/modules/tutor-workspace` | `TutorWorkspaceController` | None | None | **IMPLEMENTED & VERIFIED** |
| 30 | `tutors` | `src/modules/tutors` | 20 controllers (onboarding, availability, services, discovery, communication, reviews) | `IdentityModule`, `AuthorizationModule`, `AcademicModule`, `NotificationsModule`, `ParentsModule` | 8 services + 6 repository tokens | **IMPLEMENTED & VERIFIED** |
| 31 | `users` | `src/modules/users` | `UsersController`, `AdminUsersController` | `ConfigModule`, `IdentityModule`, `AuthorizationModule` | `UsersService`, `ProfileCompletionService`, `USERS_REPOSITORY` | **IMPLEMENTED & VERIFIED** |

> **Note:** Planned modules `payments`, `subscriptions`, `support`, and external `ai-engine` (FastAPI) from `docs/architecture/module-dependency-matrix.md` do **not** exist in `services/api/src/modules/`.
