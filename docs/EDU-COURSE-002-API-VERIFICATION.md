# EDU-COURSE-002 — API Verification Report

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15

## Endpoints Added

- `GET /api/v1/tutors/me/courses/options` — Returns tutor's declared `subjectExpertise`, `educationLevels`, and profile `languages`.
- `POST /api/v1/tutors/me/courses` — Creates a `DRAFT` course + `CourseVersion` under the authenticated tutor's declared expertise, links `TutorSubjectExpertise`, and writes `ContentAuditLog`.
- `POST /api/v1/tutors/me/courses/:courseId/submit` — Validates tutor ownership (`tutorCourseIds`) and `readinessIssues()`, transitions `CourseVersion` to `IN_REVIEW`, and records `ContentPublicationReview`.

## Automated API Test & Build Results

Command executed:
```powershell
Set-Location services/api; npx.cmd jest src/modules/course-admin/tests/ src/modules/learning-content/tests/learning-content.service.spec.ts src/modules/learning-content/tests/learning-content.integration.spec.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
```

- **Jest suites:** 4 passed (`course-admin.spec.ts`, `tutor-courses.spec.ts`, `learning-content.service.spec.ts`, `learning-content.integration.spec.ts`), 2 DB suites skipped.
- **Jest tests:** 21 passed, 11 skipped, 32 total.
- **API build (`prisma generate && nest build`):** Exited with code `0`.

## Live Database Verification Status

- **Status:** `BLOCKED`
- **Reason:** `services/api/.env` currently fails PostgreSQL authentication against `aws-0-ap-northeast-1.pooler.supabase.com:6543`, so live database-backed `.db.spec.ts` suites could not execute locally.
