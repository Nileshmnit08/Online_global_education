# Online Global Education — Entity Relationship Diagram

> Reflects actual relationships in `services/api/prisma/schema.prisma` and SQL migrations `0001`–`0034` (`34` migrations, `166` models). Dashed or annotated relationships indicate SQL FKs that lack explicit Prisma `@relation` declarations.

```mermaid
erDiagram
  User ||--o{ UserRole : "has"
  Role ||--o{ UserRole : "assigned"
  User ||--o| UserProfile : "profile"
  User ||--o| StudentProfile : "student"
  User ||--o| ParentProfile : "parent"
  User ||--o| TutorProfile : "tutor"

  User ||--o{ StudentGuardianRelationship : "student_id (Cascade)"
  User ||--o{ StudentGuardianRelationship : "guardian_user_id (Cascade)"

  TutorProfile ||--o{ TutorSubjectExpertise : "expertise (Cascade)"
  TutorProfile ||--o{ TutorService : "offers"
  TutorProfile ||--o{ LiveClass : "SQL FK tutor_id (0033)"

  Course ||--o{ CourseVersion : "versions (Cascade)"
  CourseVersion ||--o{ CourseModule : "modules (Cascade)"
  CourseModule ||--o{ CourseLesson : "lessons (Cascade)"

  User ||--o{ StudentEnrolment : "SQL FK student_id"
  StudentEnrolment ||--o{ StudentCourseEnrolment : "course_enrolments"
  User ||--o{ StudentCourseEnrolment : "SQL FK student_id"
  Course ||--o{ StudentCourseEnrolment : "SQL FK course_id"

  Assignment ||--o{ AssignmentTarget : "targets (Cascade)"
  Assignment ||--o{ AssignmentSubmission : "submissions (Cascade)"
  User ||--o{ AssignmentSubmission : "SQL FK student_id (0030)"

  LiveClass ||--o{ LiveClassParticipant : "participants (Cascade)"
  User ||--o{ LiveClassParticipant : "SQL FK user_id"

  Examination ||--o{ ExaminationAttempt : "attempts (Cascade)"
  User ||--o{ ExaminationAttempt : "SQL FK student_id (0030)"
  ExaminationAttempt ||--o| ExaminationResult : "result (Cascade)"

  User ||--o{ Certificate : "SQL FK student_id (0031)"
  Course ||--o{ Certificate : "SQL FK course_id (0031)"
  Certificate ||--o{ CertificateEvent : "events (Restrict)"
```
