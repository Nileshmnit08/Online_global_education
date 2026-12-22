# 06 — Database Model Mapping (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Schema Relationship Diagram (Student Dashboard Domain)

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o| StudentProfile : has
    User ||--o{ StudentLearningPreference : has
    User ||--o{ StudentStudyActivity : plans
    User ||--o{ StudentLearningActivityEvent : logs
    StudentEnrolment ||--o{ StudentCourseEnrolment : contains
    Course ||--o{ CourseVersion : versions
    Course ||--o{ CourseModule : modules
    CourseModule ||--o{ CourseLesson : lessons
    Assignment ||--o{ AssignmentTarget : targets
    Assignment ||--o{ AssignmentSubmission : submissions
    AssignmentSubmission ||--o| AssignmentEvaluation : evaluation
    Examination ||--o{ ExaminationTarget : targets
    Examination ||--o{ ExaminationAttempt : attempts
    ExaminationAttempt ||--o| ExaminationResult : result
    LiveClass ||--o{ LiveClassParticipant : participants
```

---

## 2. Relevant Models & Dashboard Usage

| Model | PK | Key FKs / Fields | Used by Dashboard? | Notes / Indexes |
|---|---|---|---|---|
| `User` (`users`) | `id` (UUID) | `email`, `accountStatus`, `securityVersion` | Yes | Connected to `UserProfile`, `StudentProfile`, `UserSession` |
| `StudentProfile` (`student_profiles`) | `id` (UUID) | `userId @unique`, `institutionId` | Yes (`/students/me/dashboard`) | Has **no** outgoing Prisma `@relation`s to enrolments/courses/assessments |
| `StudentEnrolment` / `StudentCourseEnrolment` | `id` (UUID) | `studentId` (unconstrained), `courseId` (unconstrained), `status` | Yes (`/learning/courses`, `/enrolments/me/courses`) | `pg_advisory_xact_lock` prevents duplicate course enrolments |
| `Course` / `CourseVersion` / `CourseModule` / `CourseLesson` | `id` (UUID) | `subjectId` (unconstrained), `courseId`, `moduleId` | Yes (`/learning/courses`) | `CourseModule` / `CourseLesson` linked to `Course` |
| `StudentCourseProgress` / `StudentLessonProgress` / `StudentLearningEvent` | `id` (UUID) | `studentId`, `courseId`, `lessonId` (all unconstrained) | Yes (`/learning/courses`, `/learning/history`) | **Orphaned** in Prisma (0 `@relation`s) |
| `StudentLearningActivityEvent` | `id` (UUID) | `studentId` → `User` (`Cascade`) | Yes (`/students/me/learning-activity`) | Distinct from orphaned `StudentLearningEvent` |
| `Assignment` / `AssignmentTarget` / `AssignmentSubmission` / `AssignmentEvaluation` | `id` (UUID) | `courseId` (unconstrained), `studentId` (unconstrained) | Yes (`/students/me/assignments`) | `AssignmentSubmission.assignmentId` lacks `@@index` in `schema.prisma` |
| `Examination` / `ExaminationTarget` / `ExaminationAttempt` / `ExaminationResult` | `id` (UUID) | `courseId` (unconstrained), `studentId` (unconstrained) | Yes (`/students/me/examinations`) | `ExaminationAttempt.examinationId` lacks `@@index` in `schema.prisma` |
| `LiveClass` / `LiveClassParticipant` | `id` (UUID) | `courseId`, `tutorId` (unconstrained), `userId` (unconstrained) | Yes (`/students/me/classes`) | `LiveClassParticipant.liveClassId` lacks `@@index` in `schema.prisma` |
| `AttendanceRecord` | `id` (UUID) | `studentId`, `liveClassId`, `courseId` (all unconstrained), `status: AttendanceStatus` | Yes (`/students/me/attendance`) | Enum: `PRESENT`, `ABSENT`, `LATE`, `EXCUSED` |
| `Notification` / `Announcement` | `id` (UUID) | `recipientUserId` / `createdBy` | Yes (`/students/me/notifications/unread-count`) | `Announcement` has `onDelete: Restrict` on `User` |
| `Certificate` | `id` (UUID) | `studentId`, `courseId` (unconstrained) | No (separate `/student/certificates` page) | Used via `StudentCertificatesController` |
