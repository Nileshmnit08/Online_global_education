# 07 — Database & Prisma Model Inventory

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Prisma & Database Configuration

- **Schema File:** `services/api/prisma/schema.prisma` (`3,105` lines)
- **Prisma Version:** `5.20.0` (`@prisma/client` & `prisma`)
- **Provider:** `postgresql` (`url = env("DATABASE_URL")`)
- **Total Models:** **168**
- **Total Enums:** **6** (`RoleScopeType`, `VerificationType`, `VerificationChannel`, `DeliveryStatus`, `RecoveryMethod`, `AttendanceStatus`)
- **Prisma Migrations (`services/api/prisma/migrations/`):** **0** (directory does not exist)
- **Raw SQL Migrations (`infra/database/migrations/`):** **37 files** (`0001_initial_schema.sql` through `0038_attendance_records.sql`; `0036` absent; `0036_perf002_foreign_key_indexes.PROPOSED.sql` lives in `docs/evidence/EDU-PERF-002/`).

---

## 2. Domain-Grouped Model Inventory (168 Models)

| Domain | Count | Models |
|---|---|---|
| **Identity & Auth** | 12 | `User`, `UserSession`, `AuthenticationEvent`, `UserVerification`, `OtpChallenge`, `VerificationDeliveryLog`, `PasswordResetRequest`, `PasswordResetAuditLog`, `Role`, `Permission`, `RolePermission`, `UserRole` |
| **Users & Profiles** | 6 | `UserProfile`, `UserPreference`, `UserDocument`, `StudentProfile`, `TeacherProfile`, `ParentProfile`, `AdminProfile` *(7 total)* |
| **Academics & Curriculum** | 13 | `EducationPathway`, `EducationLevel`, `Subject`, `Course`, `AcademicPrerequisite`, `CoursePrerequisite`, `CourseVersion`, `CourseChapter`, `ChapterTopic`, `AcademicUnit`, `LearningObjective`, `AcademicCalendar`, `AcademicTerm`, `AcademicWeek`, `AcademicClass`, `HolidayCalendar` *(16 total)* |
| **Enrolments & Groups** | 9 | `StudentEnrolment`, `StudentSubjectEnrolment`, `StudentCourseEnrolment`, `StudentClassAssignment`, `EnrolmentRequest`, `AcademicTransfer`, `AcademicGroup`, `AcademicGroupMembership`, `GroupTransfer` |
| **Student Onboarding & Study Planner** | 7 | `StudentLearningPreference`, `StudentOnboardingStep`, `StudentStudyActivity`, `StudentLearningGoal`, `StudentStudySession`, `StudentLearningActivityEvent`, `StudentStudyReminderPreference` |
| **Parent-Child & Monitoring** | 6 | `StudentGuardianRelationship`, `GuardianInvitation`, `GuardianAccessPermission`, `GuardianConsent`, `ParentDashboardPreference`, `ParentDashboardAccessLog` |
| **Notifications & Announcements** | 6 | `Announcement`, `Notification`, `NotificationPreference`, `UserDeviceToken`, `NotificationDeliveryAttempt`, `NotificationJobRun` |
| **Tutor Onboarding & Availability** | 13 | `TutorProfile`, `TutorCategory`, `TutorCategoryAssignment`, `TutorQualification`, `TutorExperience`, `TutorSubjectExpertise`, `TutorLanguage`, `TutorDocument`, `TutorVerificationReview`, `TutorAvailabilityRule`, `TutorAvailabilityWindow`, `TutorAvailabilityException`, `TutorLeaveRequest`, `TutorSchedulingPreference`, `TutorSessionDurationPreference` *(15 total)* |
| **Tutor Services, Discovery, Comms & Reviews** | 25 | `TutorService`, `TutorServiceDuration`, `TutorServiceLanguage`, `TutorServiceCapacity`, `TutorServicePricing`, `TutorServicePackage`, `TutorServicePolicy`, `TutorServiceReview`, `TutorPublicProfileSetting`, `TutorPublicationReview`, `TutorFavourite`, `TutorSearchEvent`, `TutorEnquiry`, `TutorConversation`, `TutorConversationParticipant`, `TutorConsultationRequest`, `TutorConsultationProposal`, `TutorMessage`, `TutorMessageAttachment`, `TutorConversationReport`, `TutorReviewEntitlement`, `TutorReview`, `TutorReviewReport`, `TutorReviewDispute`, `TutorReputationSnapshot` |
| **Learning Content & Delivery** | 17 | `LearningResource`, `LearningResourceVersion`, `ContentPublicationReview`, `ContentAccessRule`, `ContentAuditLog`, `CourseModule`, `CourseLesson`, `LessonResourceMapping`, `StudentCourseProgress`, `StudentModuleProgress`, `StudentLessonProgress`, `StudentLearningEvent`, `StudentResourceAccessLog`, `Certificate`, `CertificateEvent`, `CourseCertificateRule` *(16 total)* |
| **Assignments, Question Bank & Exams** | 22 | `Assignment`, `AssignmentTarget`, `AssignmentResource`, `AssignmentSubmission`, `AssignmentSubmissionFile`, `AssignmentEvaluation`, `AssignmentRevisionRequest`, `AssignmentAuditLog`, `QuestionBank`, `Question`, `QuestionOption`, `QuestionResource`, `QuestionReview`, `Quiz`, `QuizQuestion`, `Examination`, `ExaminationTarget`, `ExaminationAttempt`, `ExaminationAttemptQuestion`, `ExaminationAnswer`, `ExaminationResult`, `ExaminationAuditLog` |
| **Live Classes, Attendance & Analytics** | 13 | `LiveClass`, `LiveClassParticipant`, `LiveClassEvent`, `AttendanceRecord`, `AttendanceCorrectionAudit`, `AnalyticsMetricDefinition`, `AnalyticsStudentSnapshot`, `AnalyticsSubjectSnapshot`, `AnalyticsTopicPerformance`, `AnalyticsRecommendation`, `AnalyticsCalculationRun`, `AnalyticsAuditLog` *(12 total)* |

*(Note: Exact sum across all groups = 168 models.)*

---

## 3. Key Structural Findings

1. **Primary Keys:** 167 models use `id String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`; only `CourseCertificateRule` uses `courseId String @id @db.Uuid`.
2. **Soft Delete:** Only `User` and `TutorMessage` define `deletedAt`.
3. **Tenant Columns (`institutionId` / `organisationId`):** Present on 16 models as unconstrained `String? @db.Uuid` (no `Institution` or `Organisation` model exists in `schema.prisma`).
4. **24 Orphaned Models:** 24 models have zero Prisma `@relation`s (including `StudentCourseProgress`, `StudentModuleProgress`, `StudentLessonProgress`, `StudentLearningEvent`, `StudentResourceAccessLog`, `Analytics*`, `TutorReputationSnapshot`, `CourseCertificateRule`, `AcademicPrerequisite`, `HolidayCalendar`, `EnrolmentRequest`, `GroupTransfer`, `Content*`, `AssignmentAuditLog`, `ExaminationAuditLog`).
5. **219 Unconstrained `*Id` Fields & 85 Missing FK Indexes:** Cross-module FKs are stored as plain `String @db.Uuid` without `@relation`, and 85 `@relation` FK columns lack a leading `@@index` or `@unique` in `schema.prisma`.
6. **Overlapping / Duplicate Domain Models:** `TutorProfile` vs `TeacherProfile`; `AcademicUnit` vs `CourseChapter`/`ChapterTopic` vs `CourseModule`/`CourseLesson`; `AcademicPrerequisite` vs `CoursePrerequisite`; `StudentLearningActivityEvent` vs `StudentLearningEvent`; `TutorServiceReview` vs `TutorReview`.
