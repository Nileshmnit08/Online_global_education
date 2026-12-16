# EDU-TUTOR-PROFILE-007 — Data model audit

## Answers to the five audit questions
1. **Where are subjects defined?** `subjects` (`code` unique, `name`, `subjectCategory`, `isActive`). Subject↔pathway/level/grade is `AcademicSubjectMapping` (status `ACTIVE`). Pathways and levels are `EducationPathway` / `EducationLevel` (`PUBLISHED`). Public read endpoints: `GET /academic/subjects|pathways|levels`.
2. **Is there a specialisation model?** No. "Specialisation" is the education level within a pathway, plus the free-text focus note (`expertiseDescription`). No new table was invented.
3. **How is expertise linked to a tutor?** `TutorSubjectExpertise` (`tutor_subject_expertise`): `tutorId` (FK `TutorProfile`), `educationPathwayId`, `subjectId`, optional `educationLevelId`, optional `courseId`, `expertiseDescription`, `experienceYears`, timestamps.
4. **Is there a per-subject approval workflow?** **No.** The table has no status, reviewer, reviewed-at or rejection columns, and there is no expertise audit table. Approval exists only at tutor-profile level (`TutorProfile.verificationStatus`) via `api/v1/admin/tutors` (`applications`, `:id/review`, `:id/approve`, `:id/verification-history`), restricted to SUPER_ADMIN, PLATFORM_ADMIN and ACADEMIC_MANAGER.
5. **How does the Course Builder use expertise?** `GET /tutors/me/courses/options` reads the tutor's expertise; `createDraft` requires that the subject is in the tutor's expertise. It does not check profile verification. Creating a course links the first unlinked expertise row to the course (or creates a linked copy).

## The gap (documented, not implemented)
The spec says not to invent a status model silently. The statuses shown in the UI are therefore the **profile** verification status, and the page says so.

**Smallest safe proposal (needs a migration and explicit approval):**
- Add to `tutor_subject_expertise`: `status` (PENDING default / APPROVED / REJECTED), `reviewed_by`, `reviewed_at`, `rejection_reason`.
- Add admin routes `POST /admin/tutors/:profileId/expertise/:id/approve|reject` (same roles as profile review), writing the existing verification history.
- Tutor writes always create PENDING and can never set status.
- Gate the Course Builder on APPROVED.
- Backfill existing rows as APPROVED for already-approved profiles.

**Nothing was migrated.**
