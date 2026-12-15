# EDU-COURSE-002 — Implementation Report

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15

## Backend (`services/api`)

- **`services/api/src/modules/course-admin/dto/tutor-courses.dto.ts`**
  - Added `CreateTutorCourseDto`, `SubmitTutorCourseDto`, `TutorModuleInputDto`, and `TutorLessonInputDto` with `class-validator` rules.
- **`services/api/src/modules/course-admin/tutor-courses.service.ts`**
  - `options(userId)`: Queries `TutorProfile` (`subjectExpertise`, `languages`), `Subject`, and `EducationLevel` to return `{ hasProfile, hasExpertise, expertise, educationLevels, languages }`.
  - `createDraft(userId, dto)`: Validates tutor profile and matching `TutorSubjectExpertise` for `dto.subjectId`, forces `Course.status = 'DRAFT'` and `CourseVersion.status = 'DRAFT'` (`versionNumber: 1`), links or creates `TutorSubjectExpertise.courseId`, creates `AcademicUnit` / `LearningObjective` records for learning outcomes, creates `CourseModule` / `CourseLesson` rows, and writes a `ContentAuditLog` (`TUTOR_COURSE_CREATED`).
  - `submitForApproval(userId, courseId, dto)`: Verifies tutor ownership via `tutorCourseIds(this.prisma, userId, courseId)`, validates readiness via `readinessIssues()`, updates `CourseVersion.status` to `'IN_REVIEW'`, and creates a `ContentPublicationReview` record with `submittedBy: userId` and `decision: PENDING_IN_DATABASE`.
- **`services/api/src/modules/course-admin/tutor-courses.controller.ts`**
  - Exposed `@Roles('TUTOR', 'TEACHER')` endpoints under `/api/v1/tutors/me/courses`:
    - `GET /api/v1/tutors/me/courses/options`
    - `POST /api/v1/tutors/me/courses`
    - `POST /api/v1/tutors/me/courses/:courseId/submit`
- **`services/api/src/modules/course-admin/course-admin.module.ts`**
  - Registered `TutorCoursesController` and `TutorCoursesService`.
- **`services/api/src/modules/learning-content/learning-content.service.ts`**
  - Added self-approval and self-rejection guards (`latest.submittedBy === actor.userId` throws `ForbiddenException`) in `approveContent` and `rejectContent`.

## Frontend (`apps/web`)

- **`apps/web/src/components/tutor/dashboard.tsx`**
  - Added `Create New Course` CTA in `TutorWelcome` linking to `/tutor/courses/new`.
  - Updated `TutorCoursePreview` empty state to `"Start sharing your expertise with students."` with `"Create Your First Course"` CTA linking to `/tutor/courses/new`.
- **`apps/web/src/components/tutor/lists.tsx`**
  - Updated `TutorCourseList` empty state to `"Start sharing your expertise with students."` with `"Create Your First Course"` CTA linking to `/tutor/courses/new`.
- **`apps/web/src/app/tutor/courses/page.tsx`**
  - Added `+ Create New Course` button linking to `/tutor/courses/new`.
- **`apps/web/src/components/tutor/course/builder.tsx` & `apps/web/src/app/tutor/courses/new/page.tsx`**
  - Implemented `TutorCourseBuilder` 7-step wizard:
    1. Select Expertise (with missing-expertise profile completion prompt linking to `/tutor/profile/edit`)
    2. Course Information
    3. Learning Outcomes
    4. Curriculum Builder (modules & lessons with reordering)
    5. Teaching Resources
    6. Assessments
    7. Preview & Save (`Save Draft` and `Submit for Admin Approval`)
  - Included the `AI Course Assistant` sidebar in an explicit unavailable state (`AI provider is not configured in this environment...`) without making paid provider calls.
