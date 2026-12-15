# Online Global Education — Known Issues & Verification of Section 10 Items

## 1. Status of the 14 Historical Attention Areas

| # | Area | Current Status | Code Evidence |
|---|---|---|---|
| 1 | Public course listing excludes draft/archived | **RESOLVED** | `AcademicRepository.listCourses` (`academic.repository.ts:218-220`) filters `status: 'PUBLISHED'`; `CourseContentService` & `LearningContentService` restrict unpublished content (`230d98b`). |
| 2 | Tutor ownership prevents editing others' courses | **RESOLVED** | `LearningContentService.assertCanEditCourse` (`1134-1140`), `AssessmentsService` (`793-825`), `AssignmentsService` (`599-624`), `ClassesService` (`62-69`), and `tutor-course-access.ts` enforce ownership/assignment. |
| 3 | Assignment & exam security (answer keys & private notes) | **RESOLVED** | `AssessmentsController.getQuestion` is staff-only; `AssessmentsService.sanitizeAttemptForStudent` (`726-766`) strips answer keys/explanations until `resultStatus === 'PUBLISHED' && now > exam.endAt`; `AssignmentsService` (`686`) nulls `privateNotes`. |
| 4 | Parent-child relationships verified | **RESOLVED** | `ParentsService.verifyRelationship` (`parents.service.ts:379-384`) blocks self-activation by the initiating guardian; requires `accessStatus === 'ACTIVE'`. |
| 5 | Parent assignment access follows explicit permissions | **RESOLVED** | `ParentAssignmentsService` (`196-215`) checks `ACTIVE` relationship + `VIEW_ASSIGNMENTS` permission. |
| 6 | Parent APIs protect unauthorized grades/submissions | **RESOLVED (with nuance)** | `ParentMonitoringService`, `LearningAnalyticsService`, `LearningDeliveryService`, and `ParentAssignmentsService` check granular permissions (`VIEW_RESULTS`, `VIEW_LEARNING_PROGRESS`, `VIEW_ASSIGNMENTS`); note `VIEW_ASSIGNMENTS` includes released assignment grades/feedback (`184-186`). |
| 7 | Class history uses real session records | **RESOLVED** | `ClassesService` (`classes.controller.ts` / `classes.service.ts`) queries real `LiveClass` records. |
| 8 | Classroom join authorization enforced by backend | **PARTIALLY RESOLVED** | `ClassesService.present` (`530-534`) gates `meetingUrl` by role (`TUTOR` / booked `STUDENT` inside join window), never exposing links to admins/parents. **Remaining gap:** external `meetingUrl` links can still be copied/shared until live video tokens exist. |
| 9 | Meeting tokens/credentials protected | **N/A (No Video SDK)** | No live video SDK is integrated; `setMeetingLink` enforces `https://` and blocks embedded URL credentials (`479-490`). |
| 10 | Notification reminders handle cancel/reschedule | **RESOLVED** | `EDU-WEB-032` notification sync/monitor handles class lifecycle updates and `24h`/`1h`/`15m` reminders (`NotificationMonitorController`). |
| 11 | Tutor profile & settings save actual backend data | **RESOLVED** | `apps/web/src/components/tutor/account/` & `lib/tutorAccount.ts` save profile/preferences/notifications against `/api/v1/users/me/*` and `/api/v1/tutors/me/*`. |
| 12 | Course catalogue displays real published courses | **RESOLVED (Code)** | `CourseGrid` & `PublicCourses` fetch `/api/v1/courses/catalogue`; **production blocker:** `DATABASE_URL` must include `?pgbouncer=true` on port `6543` to avoid Prisma `42P05`/`26000` errors. |
| 13 | DB foreign keys reference correct student/user models | **RESOLVED** | `0030_student_foreign_keys.sql` and `0033_class_sessions.sql` fixed legacy `students(id)` / `tutors(id)` FKs to `users(id)` / `tutor_profiles(id)`. |
| 14 | File upload & storage use real storage services | **UNRESOLVED / BLOCKED** | `UsersModule` uses `MockStorageAdapter` (in-memory); `LearningContentModule`/`AssignmentsModule` use `PrivateObjectStorageAdapter` (`https://storage.private.edu-platform.internal`); `completeAssignmentUpload` rejects with `409 ConflictException`. |

---

## 2. Additional Technical Debt & Gaps

- **Prisma vs SQL Drift:** `schema.prisma` omits `@relation` links and several SQL indexes/uniques on `UserRole`, `StudentCourseEnrolment`, `TutorSubjectExpertise`, `LiveClass`, `LiveClassParticipant`, `ExaminationAttempt`, and `Certificate`.
- **Uncommitted Docs & Pending Sprints:** `docs/EDU-*.md` (`32` untracked files) sit in the working tree; `EDU-WEB-028` through `036` were developed locally without live production deployment verification.
- **Sibling App Folders:** `apps/academic-cms`, `apps/student-mobile`, `apps/parent-mobile`, `apps/tutor-mobile`, and `packages/api-client` lack `package.json`/`pubspec.yaml` and are not runnable.
- **Deployable Fallback URL:** `apps/web/src/lib/apiUrl.ts` still falls back to `https://api-brown-seven-35.vercel.app` when `API_URL` is unset on Vercel (must ensure `API_URL` is set on `online-global-education-web` or update fallback).
