# EDU-COURSE-001 — Baseline Audit

**Sprint:** EDU-COURSE-001 (Controlled Architecture Audit + UI Mockups)  
**Date:** 2026-12-15  
**Git Baseline:** `main` (`b4d86a0`), preserving all uncommitted `EDU-I18N-002` changes.

## 1. Existing Frontend Architecture (`apps/web`)

- **Public & Student Discovery:** `/courses`, `/courses/[courseId]`, `/student/courses`, `/student/courses/[courseId]` (`curriculum`, `learn`, `materials`), `/student/explore/[courseId]`.
- **Admin Course Management (EDU-WEB-028):** `/admin/courses`, `/admin/courses/new`, `/admin/courses/[courseId]`, `/admin/courses/[courseId]/preview` (`components/admin-courses/{wizard,editor,curriculum,form,list,tutor-picker}.tsx`).
- **Tutor Courses (EDU-WEB-021 / 026):** `/tutor/courses`, `/tutor/courses/[courseId]` (`curriculum`, `materials`, `preview`, `students`) (`components/tutor/course/{overview,curriculum,materials}.tsx`, `courses-overview.tsx`).
- **Gap:** Tutors currently have **no** "Create New Course" wizard, **no** AI Course Builder, **no** "Submit for Review" action, and **no** Admin Course Approval Queue UI.

## 2. Existing Backend Architecture (`services/api`)

- **`CourseAdminModule` (`/api/v1/admin/courses`):** Admin-only (`@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN')`) course creation, update, publish, unpublish, archive, and `readinessIssues()` checks (`course-readiness.ts`).
- **`LearningContentModule` (`/api/v1`):** Public/student catalogue (`listCatalogue`, `getCourseDetail`, `getCourseContentTree`), versioned modules/lessons/content blocks/resources, `submitForReview`, `approveContent`, `rejectContent`, `publishCourseVersion`, `archiveCourseVersion`, `listReviews`, `listAuditLogs`.
- **`EnrolmentModule` (`/api/v1/enrolments`):** `EnrolmentValidationService` blocks enrolment unless `course.status === 'PUBLISHED'` and `hasPublishedVersion(courseId)` is true.
- **Tutor Ownership (`tutor-course-access.ts`):** `tutorCourseIds()` restricts tutor access to courses linked via `TutorSubjectExpertise`, `GroupInstructor`, or `GroupSubject`.

## 3. Existing Prisma Models Reused

| Model | Purpose | Reused For |
|---|---|---|
| `Course` | Top-level course metadata & `status` | Course identity, subject, level, language, `status` |
| `CourseVersion` | Versioned snapshots (`versionNumber`, `status`, `publishedAt`, `createdBy`) | Draft/review/published separation & versioning |
| `CourseModule` / `CourseLesson` | Ordered curriculum tree | Curriculum & lesson builder |
| `CourseLessonContentBlock` | Rich lesson blocks | Lesson content |
| `LearningResource` / `LessonResourceLink` | Uploaded/external materials with `scanStatus` | Resources & virus-scan gating |
| `ContentPublicationReview` | `submittedBy`, `reviewedBy`, `decision`, `reviewNotes` | Admin approval & feedback |
| `ContentAuditLog` | Immutable action trail | Auditability |
| `AcademicUnit` / `LearningObjective` / `CoursePrerequisite` | Outcomes & prerequisites | Step 2 Outcomes |
| `StudentCourseEnrolment` | Student enrolments | Enrolment gating |

## 4. Historical Regression Check (`EDU-WEB-015`, `028`, `029`, `034`)

- **Draft-course exposure:** Fixed — `listCatalogue` sets `includeUnpublished: isAdmin`; `getCourseDetail` enforces `assertCanViewCourseMetadata`.
- **Tutor ownership (S3):** Fixed — `tutorCourseIds()` centralizes tutor-course authorization.
- **Public courses fallback API_URL (034):** Fixed.
