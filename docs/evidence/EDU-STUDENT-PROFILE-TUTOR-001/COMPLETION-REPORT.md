# EDU-STUDENT-PROFILE-TUTOR-001 — Completion Report

**Sprint ID:** `EDU-STUDENT-PROFILE-TUTOR-001`  
**Date:** 2026-12-22  
**Branch:** `main` (Starting commit `cba46a0`) — All pre-existing uncommitted changes preserved untouched.

---

## 1. Relationship Audit & Root Cause
- **Root Cause:** `/student/profile` (`apps/web/src/app/student/profile/page.tsx`) rendered `StudentProfileCard`, `PersonalInformation`, and `AcademicInformation` (which only listed enrolled courses), with no API call or UI section for assigned tutors.
- **Authoritative Relationship Model:** Inspected `services/api/src/modules/learning-content/tutor-course-access.ts` (`teachingSourceSql()` / `tutorCourseIds()`). A tutor's authorized courses come from three authoritative sources:
  1. `tutor_subject_expertise` (`course_id`)
  2. `group_instructors` (`status = 'ACTIVE'`, within `assigned_from`/`assigned_to`) + `academic_groups` (`status <> 'ARCHIVED'`, `course_id`)
  3. `group_subjects` (`status = 'ACTIVE'`) + `academic_groups` (`status <> 'ARCHIVED'`, `course_id`)
- **Student Enrolment & Isolation:** Combined with `student_course_enrolments` (`student_id = user.userId`, `status IN ('ACTIVE', 'IN_PROGRESS', 'ENROLLED')`), `courses`, `student_profiles.institution_id` scope, `tutor_profiles`, `users` (`deleted_at IS NULL`, `account_status = 'ACTIVE'`), `user_profiles`, and `tutor_public_profile_settings` (`publication_status = 'PUBLISHED'` for `publicSlug`).

---

## 2. Files Modified / Created
- **Backend (`services/api/src/modules/students/`):**
  - `interfaces/students.interfaces.ts`: Added `StudentTutorCourseAssociation`, `StudentAssignedTutorRecord`, `IStudentsRepository.findAssignedTutors`
  - `students.repository.ts`: Implemented `findAssignedTutors(studentUserId)` (single SQL query + deduplication by `tutorId`; zero private email/phone/payout/internal notes projected)
  - `students.service.ts`: Added `getAssignedTutors(userId)`
  - `students.controller.ts`: Added `GET /api/v1/students/me/tutors` with `@Roles('STUDENT')` and `@CurrentUser() user.userId`
  - `tests/in-memory-students.repository.ts` & `tests/student-tutors.spec.ts` (new): Unit/controller isolation & RBAC tests
- **Frontend (`apps/web/src/`):**
  - `lib/account.ts`: Added `StudentTutorCourseAssociation`, `StudentAssignedTutor`
  - `hooks/account.ts`: Added `useAssignedTutors()`
  - `components/account/MyTutorsSection.tsx` (new): Independent `Query` card with `TutorsSkeleton`, empty state, calm error/retry, verified badge (only when `isVerified`), course links, and `View Tutor Profile` link (only when `publicSlug` is published)
  - `app/student/profile/page.tsx`: Mounted `<Card title="My Tutors"><MyTutorsSection /></Card>`
  - `e2e/student-profile-tutors.spec.ts` (new): Mocked Playwright E2E covering multi-tutor, one-tutor-multiple-courses deduplication, empty state, isolated error/retry, no `studentId` in URLs, and 360px mobile overflow.

---

## 3. Verification & Acceptance Status

| Check / Acceptance Item | Status | Evidence |
|---|---|---|
| Mandatory Standards Reviewed | **PASS** | `EDU-ENGINEERING-STANDARD-001.md` & `EDU-ENGINEERING-QA-002.md` read |
| `@edu/web` Typecheck, Vitest (`616/618` passed), `next build` | **PASS** | `web_tc=0`, `web_vt=0`, `web_build=0` |
| `@edu/api` `students` Jest & Typecheck | **PASS** | `api_tc=0`, `api_students_test=0`: `3` suites passed (`students.service.spec.ts`, `students.integration.spec.ts`, `student-tutors.spec.ts`; `6/11` tests passed), `1` DB suite (`students-dashboard.db.spec.ts`, `5` tests) skipped without live DB |
| Real PostgreSQL DB E2E (Scenarios A–F) | **NOT TESTED** | No throwaway PostgreSQL DB running in this environment |
| Playwright E2E (`student-profile-tutors.spec.ts`) | **NOT TESTED** | Port `3001` `EADDRINUSE` in Windows sandbox (`task-318`); spec authored and typechecked |
| Lint | **BLOCKED** | No ESLint config in repo (`EDU-ENGINEERING-STANDARD-001` Gap G-1) |
