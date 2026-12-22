# 08 — Database Relationship Map

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Core Entity Relationship Diagram (Validated Against `schema.prisma`)

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o| StudentProfile : has
    User ||--o| ParentProfile : has
    User ||--o| TutorProfile : has
    User ||--o| TeacherProfile : has
    User ||--o| AdminProfile : has
    User ||--o{ UserSession : owns
    User ||--o{ UserRole : assigned
    Role ||--o{ UserRole : grants
    Role ||--o{ RolePermission : includes
    Permission ||--o{ RolePermission : grantedBy

    User ||--o{ StudentGuardianRelationship : "student / guardian"
    StudentGuardianRelationship ||--o{ GuardianAccessPermission : scopes
    StudentGuardianRelationship ||--o{ GuardianConsent : records

    TutorProfile ||--o{ TutorSubjectExpertise : teaches
    TutorProfile ||--o{ TutorAvailabilityRule : schedules
    TutorProfile ||--o{ TutorService : offers

    Course ||--o{ CourseVersion : versions
    Course ||--o{ CourseModule : modules
    CourseModule ||--o{ CourseLesson : lessons
    Assignment ||--o{ AssignmentSubmission : receives
    AssignmentSubmission ||--o{ AssignmentEvaluation : gradedBy
    Examination ||--o{ ExaminationAttempt : attempts
    ExaminationAttempt ||--o| ExaminationResult : produces
    LiveClass ||--o{ LiveClassParticipant : joins
    AttendanceRecord ||--o{ AttendanceCorrectionAudit : auditedBy
```

---

## 2. Relationship Chain Validation

### A. `User` → `StudentProfile` → Downstream Academic Entities
- `User` → `StudentProfile` (`userId @unique`, `onDelete: Cascade`) is **connected**.
- **Unconstrained Downstream Links:** `StudentProfile` has **no** outgoing Prisma `@relation`s. Downstream student models (`StudentEnrolment`, `StudentCourseEnrolment`, `AssignmentSubmission`, `ExaminationAttempt`, `ExaminationResult`, `LiveClassParticipant`, `AttendanceRecord`, `StudentCourseProgress`, `StudentModuleProgress`, `StudentLessonProgress`) reference `studentId` / `userId` as plain `String @db.Uuid` without `@relation`.
- **Direct `User` Relations:** `User` does have direct `@relation`s to `StudentLearningPreference`, `StudentOnboardingStep`, `StudentStudyActivity`, `StudentLearningGoal`, `StudentStudySession`, `StudentLearningActivityEvent`, and `StudentStudyReminderPreference`.

### B. `User` → `ParentProfile` → Parent-Student Relationships
- `User` → `ParentProfile` (`userId @unique`, `onDelete: Cascade`) is **connected**.
- `StudentGuardianRelationship`, `GuardianInvitation`, `GuardianConsent`, `ParentDashboardPreference`, and `ParentDashboardAccessLog` all attach directly to `User` (`studentId` / `guardianUserId` / `parentUserId`), **not** to `ParentProfile` or `StudentProfile`.

### C. `User` → `TutorProfile` → Courses, Students, Assessments, Live Classes
- `User` → `TutorProfile` (`userId @unique`, `onDelete: Cascade`) is **connected**.
- **Connected to `TutorProfile`:** `TutorCategoryAssignment`, `TutorQualification`, `TutorExperience`, `TutorSubjectExpertise` (its `subjectId`/`courseId`/`educationLevelId` are unconstrained), `TutorLanguage`, `TutorDocument`, `TutorVerificationReview`, `TutorAvailabilityRule`, `TutorAvailabilityException`, `TutorLeaveRequest`, `TutorSchedulingPreference`, `TutorSessionDurationPreference`, `TutorService`, `TutorPublicProfileSetting`, `TutorPublicationReview`, `TutorFavourite`.
- **Disconnected from `TutorProfile` / `User`:** `Course`, `Assignment`, `AssignmentEvaluation`, `Examination`, `LiveClass`, `AttendanceRecord`, `TutorEnquiry`, `TutorReview`, `TutorReputationSnapshot`, and `Analytics*` have **no** Prisma `@relation` to `TutorProfile` or `User`.

---

## 3. Cascade & Deletion Risks

- `User.deletedAt` and `TutorMessage.deletedAt` are the only soft-delete columns; child models generally use `onDelete: Cascade` (which only fires on hard delete).
- `Announcement` uses `onDelete: Restrict` on `User`, which will block hard deletion of any user who created an announcement.
- `CertificateEvent`, `TutorConversation`, `TutorMessage`, `TutorConsultationRequest`, `TutorConversationReport`, `TutorReview`, `TutorReviewReport`, and `TutorReviewDispute` also use `onDelete: Restrict`.
- `infra/database/migrations/0030_student_foreign_keys.sql` notes `STATUS: NOT APPLIED to any hosted database`, reflecting historical FK drift between legacy `students` and `users`.
