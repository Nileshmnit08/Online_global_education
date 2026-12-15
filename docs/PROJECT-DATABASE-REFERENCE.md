# Online Global Education — Database Reference

- **Engine:** PostgreSQL (Supabase)
- **ORM:** Prisma (`services/api/prisma/schema.prisma`)
- **Counts Verified:** **166** Prisma models, **5** Prisma enums, **34** SQL migrations (`infra/database/migrations/0001_initial_schema.sql` through `0034_notification_security.sql`).

---

## 1. Prisma Enums (5)

1. `RoleScopeType` (`@@map("role_scope_type_enum")`): `PLATFORM`, `ORGANISATION`, `INSTITUTION`
2. `VerificationType` (`@@map("verification_type_enum")`)
3. `VerificationChannel` (`@@map("verification_channel_enum")`)
4. `DeliveryStatus` (`@@map("delivery_status_enum")`)
5. `RecoveryMethod` (`@@map("recovery_method_enum")`)

---

## 2. Core Relationship Audit (14 Key Relationships)

| Relationship | Prisma Models & FKs | `onDelete` Rule | Constraints / Indexes | Discrepancies vs SQL |
|---|---|---|---|---|
| **User -> Role** | `User` <-> `UserRole` (`userId`, `roleId`) <-> `Role` | `Cascade` on both | `Role.code` `@unique` | SQL `uq_user_roles_scope` & `idx_user_roles_*` not in `schema.prisma` |
| **Parent -> Child** | `User` <-> `StudentGuardianRelationship` (`studentId`, `guardianUserId`) | `Cascade` on both | `@@index([studentId])`, `[guardianUserId]`, `[accessStatus]` | SQL `0014` partial unique `uq_student_guardian_active` & `CHECK (student_id <> guardian_user_id)` |
| **Tutor -> Expertise** | `TutorProfile` -> `TutorSubjectExpertise` (`tutorId`, `subjectId`, `courseId`, `educationLevelId`) | `Cascade` (`tutorId`) | `@@index([tutorId])` | SQL `0018` FKs on `education_pathway_id`/`subject_id`/`course_id`/`education_level_id` & `uq_tse_tutor_assignment` omitted in Prisma |
| **Tutor -> Assigned Courses** | No `TutorCourse` table; linked via `TutorSubjectExpertise.courseId`, `TutorService.courseId`, `AcademicGroup.courseId` + `GroupInstructor` | `SET NULL` / `CASCADE` (SQL) | Group/service indexes | Legacy `courses.tutor_id` in `0001` absent from Prisma `Course` |
| **Course -> Version** | `Course` -> `CourseVersion` (`courseId`) | `Cascade` | `@@unique([courseId, versionNumber])` | Consistent |
| **Version -> Modules** | `CourseVersion` -> `CourseModule` (`courseVersionId`, `courseId`) | `Cascade` (`courseVersionId` nullable) | `idx_course_modules_version_seq` | `courseId` FK in SQL (`0001`/`0024`), no Prisma `@relation` |
| **Module -> Lessons** | `CourseModule` -> `CourseLesson` (`moduleId`) | `Cascade` | `@@unique([moduleId, sequenceNumber])`, `idx_course_lessons_module_status` | Reconciled in `0029` |
| **Student -> Enrolment** | `StudentEnrolment` & `StudentCourseEnrolment` (`studentId`, `courseId`, `studentEnrolmentId`) | `SetNull` (`studentEnrolmentId`); SQL `Cascade` (`studentId`), `Restrict` (`courseId`) | `enrolmentNumber` `@unique` | **Missing in Prisma:** `@relation` to `User`/`Course`, `idx_student_enrolments_*`, `idx_student_crs_enrol_student`, and `@@unique([studentId, courseId])` |
| **Student -> Assignment** | `Assignment` -> `AssignmentTarget` (`targetType`, `targetId`) & `AssignmentSubmission` (`studentId`) | `Cascade` | `@@unique([assignmentId, targetType, targetId])` | No direct FK from `Assignment` to `Student` |
| **Assignment -> Submission** | `Assignment` -> `AssignmentSubmission` (`assignmentId`, `studentId`) | `Cascade` | `uq_assignment_submission_attempt`, `idx_assignment_submissions_student` | `0030` fixed `studentId` FK to `users(id)` |
| **Tutor -> Class Session** | `LiveClass` (`tutorId`) | SQL `0033`: `tutor_profiles(id) ON DELETE CASCADE` | None in Prisma for `tutorId` | Missing Prisma `@relation` to `TutorProfile` & `@@index([tutorId])` |
| **Student -> Class Session** | `LiveClass` -> `LiveClassParticipant` (`liveClassId`, `userId`) | `Cascade` (`liveClassId`), `NO ACTION` (`userId` in SQL) | `@@unique([liveClassId, userId])`, `@@index([userId])` | Missing Prisma `@relation` to `User` |
| **Student -> Assessment** | `Examination` -> `ExaminationAttempt` -> `ExaminationResult` (`studentId`) | `Cascade` | `uq_exam_attempt_number`, `idx_exam_attempts_student`, `attemptId` `@unique` | `0030` fixed `studentId` FKs to `users(id)`; missing Prisma `@relation` to `User` |
| **Student -> Certificate** | `Certificate` (`studentId`, `courseId`) -> `CertificateEvent` | `Restrict` (SQL `0031`) | `certificateNumber` `@unique`, `uq_certificate_student_course` | Missing Prisma `@relation`s to `User`/`Course` and `idx_certificates_issued_at` |

---

## 3. Migrations, RLS Policies, Tests & Seed Scripts

- **Migrations (`infra/database/migrations/`):** `0001_initial_schema.sql` through `0034_notification_security.sql`. Reconciliations in `0029_prisma_schema_reconciliation.sql`, `0030_student_foreign_keys.sql`, and `0033_class_sessions.sql` resolved `0001` vs `0024/0026/0027` legacy table/FK drift.
- **RLS Policies:** Enabled on `0001` tenant-scoped tables (`tenant_isolation_*` policies), and enabled with **table-owner-only access (no permissive policies)** in `0031` (`certificates*`), `0033` (`live_classes*`), and `0034` (`notifications*`).
- **SQL Tests:** `infra/database/tests/0001_schema_validation.sql` (RLS A/B isolation + ledger immutability) and `0029_validation.sql`.
- **Seed / CLI Scripts:** `0006` seeds 11 roles & 19 permissions; `services/api/src/cli/bootstrap-admin.ts` & `reset-admin-password.ts` (`npm run admin:bootstrap`, `admin:reset-password`); `services/api/scripts/seed-catalog.js` & `admin-sql.js`.
