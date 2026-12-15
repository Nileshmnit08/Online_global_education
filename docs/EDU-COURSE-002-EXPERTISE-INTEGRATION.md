# EDU-COURSE-002 — Expertise Integration Report

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15

## How Tutor Expertise Connects to Course Creation

1. **Backend Source of Truth:** `TutorCoursesService.options(userId)` reads `TutorProfile.subjectExpertise` and `TutorProfile.languages` from Prisma, resolving `Subject.name` and `EducationLevel.name`.
2. **Server-Side Expertise Enforcement:** `TutorCoursesService.createDraft(userId, dto)` verifies that `dto.subjectId` matches one of the authenticated tutor's `TutorSubjectExpertise` entries; otherwise it throws `ForbiddenException`.
3. **Ownership Linking:** Creating a draft attaches `courseId` to the matching `TutorSubjectExpertise` row (or creates a new `TutorSubjectExpertise` row when the tutor already has a course for that subject) so `tutorCourseIds()` recognizes ownership immediately.
4. **Frontend Missing-Expertise Handling:** When `hasExpertise` is `false`, `TutorCourseBuilder` displays a profile-completion prompt with a direct link to `/tutor/profile/edit` rather than allowing course creation under an undeclared subject.
5. **AI Course Assistant:** No AI provider SDK or API key is configured in `services/api` or `.env`; `AI Course Assistant` renders all 8 actions with an explicit unavailable notice and never auto-saves, submits, approves, or publishes. Live AI generation is **BLOCKED** pending approved server-side AI configuration.
