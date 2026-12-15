# EDU-COURSE-002 — Security Tests Report

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15

## Authorization & Integrity Controls Verified

| Control | Implementation | Verification |
|---|---|---|
| Session-derived tutor identity | `TutorCoursesController` reads `req.user.userId`; no tutor ID is accepted from request body | `tutor-courses.spec.ts` (PASS) |
| Role guard on tutor endpoints | `@Roles('TUTOR', 'TEACHER')` on `TutorCoursesController` | Controller decorator + unauthenticated redirect E2E (PASS) |
| Declared expertise enforcement | `TutorCoursesService.createDraft` throws `ForbiddenException` when `subjectId` is not in `profile.subjectExpertise` | `tutor-courses.spec.ts` (PASS) |
| Forced `DRAFT` creation status | `createDraft` hardcodes `Course.status = 'DRAFT'` and `CourseVersion.status = 'DRAFT'` | `tutor-courses.spec.ts` (PASS) |
| Cross-tutor submission prevention | `submitForApproval` checks `tutorCourseIds(this.prisma, userId, courseId)` and throws `ForbiddenException` | `tutor-courses.spec.ts` (PASS) |
| Self-approval / self-rejection prevention | `LearningContentService.approveContent` and `rejectContent` throw `ForbiddenException` when `latest.submittedBy === actor.userId` | `tutor-courses.spec.ts` (PASS) |
| Unauthenticated route protection | `/tutor/courses/new` redirects unauthenticated visitors | `e2e/tutor-course-builder.spec.ts` (PASS) |
