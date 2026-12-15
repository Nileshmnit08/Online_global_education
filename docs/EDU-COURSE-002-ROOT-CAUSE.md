# EDU-COURSE-002 — Root Cause Report

**Sprint:** EDU-COURSE-002 (Tutor Expertise-Based Course Creation)  
**Date:** 2026-12-15  
**Scope:** `apps/web` and `services/api`

## Confirmed Root Causes

1. **Missing Tutor Course Creation UI & Route (`apps/web`)**
   - `apps/web/src/components/tutor/dashboard.tsx` (`TutorWelcome`, `TutorCoursePreview`), `apps/web/src/app/tutor/courses/page.tsx` (`TutorCoursesPage`), and `apps/web/src/components/tutor/lists.tsx` (`TutorCourseList`) had no **Create New Course** CTA or route.
   - Empty states in `TutorCoursePreview` and `TutorCourseList` only displayed `"No courses are linked to you yet"` with no guided course-creation entry point.
   - No `/tutor/courses/new` route existed for tutors.

2. **Admin-Only Course Creation Endpoint (`services/api`)**
   - `CourseAdminController` (`POST /api/v1/admin/courses`) only allowed `SUPER_ADMIN` / `PLATFORM_ADMIN` to create courses.
   - No tutor-facing endpoint existed to load declared `TutorSubjectExpertise` options or create a `DRAFT` course under a tutor's declared expertise (`POST /api/v1/tutors/me/courses`), nor to submit that course for admin approval (`POST /api/v1/tutors/me/courses/:courseId/submit`).

3. **Missing Self-Approval Guard in Review Service (`services/api`)**
   - `LearningContentService.approveContent` and `LearningContentService.rejectContent` in `services/api/src/modules/learning-content/learning-content.service.ts` did not reject review decisions when `latest.submittedBy === actor.userId`.
