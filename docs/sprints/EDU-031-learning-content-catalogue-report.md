# EDU-031 — Course Catalogue, Learning Content & Digital Resource Management Verification Report

**Sprint:** EDU-031  
**Phase:** Phase 6 — Learning & Content  
**Status:** IMPLEMENTED & UNIT/INTEGRATION TESTED (Pending Live PostgreSQL Migration Execution)

---

## 1. Delivered Scope

### A. Database & Schema (`0024_edu031_learning_content_catalogue.sql` & Prisma)
- Reuses existing Academic Engine entities (`courses`, `course_versions`, `academic_units`, `subjects`, `education_pathways`, `education_levels`) without duplicating master records.
- Extends `course_modules` (`course_version_id`, `description`, `academic_unit_id`, `sequence_number`, `estimated_duration_minutes`, `status`, `created_by`).
- Adds `course_lessons`, `lesson_content_blocks`, `learning_resources`, `lesson_resource_links`, `content_publication_reviews`, `content_access_rules`, and `content_audit_logs`.

### B. Backend Module (`services/api/src/modules/learning-content/`)
- **Catalogue & Versioning:** `GET /api/v1/courses/catalogue`, `GET /api/v1/courses/:courseId`, `GET /api/v1/courses/:courseId/versions`, `POST /api/v1/courses/:courseId/versions` (draft cloning), `GET /api/v1/courses/:courseId/content`.
- **Module Authoring:** `POST/GET /api/v1/courses/:courseId/modules`, `PATCH/DELETE /api/v1/modules/:moduleId`, `PATCH /api/v1/modules/:moduleId/reorder`.
- **Lesson & Block Authoring:** `POST/GET /api/v1/modules/:moduleId/lessons`, `GET/PATCH/DELETE /api/v1/lessons/:lessonId`, `PATCH /api/v1/lessons/:lessonId/reorder`.
- **Private Digital Resources:** `POST /api/v1/resources/upload/initiate`, `POST /api/v1/resources/upload/complete`, `POST /api/v1/resources/external`, `GET /api/v1/resources`, `GET/PATCH /api/v1/resources/:resourceId`, `POST /api/v1/lessons/:lessonId/resources`, `DELETE /api/v1/lessons/:lessonId/resources/:resourceId`.
- **Moderation & Publication:** `POST /api/v1/content/:contentId/submit-review`, `POST /api/v1/content/:contentId/approve`, `POST /api/v1/content/:contentId/reject`, `POST /api/v1/courses/:courseId/versions/:versionId/publish`, `POST /api/v1/courses/:courseId/versions/:versionId/archive`, `GET /api/v1/content/reviews`, `GET /api/v1/content/audit-logs`.

### C. Security & Governance Controls
- **Immutable Published Versions:** Editing modules/lessons on `PUBLISHED` or `ARCHIVED` versions returns `409 Conflict`; authors clone into a new `DRAFT` version.
- **Private Storage & Malware Gating:** Enforces MIME allowlists, dangerous-extension denylist, size caps, HMAC-signed presigned upload URLs, and expiring signed download URLs. Resources with `PENDING`, `INFECTED`, or `FAILED` scan status cannot be downloaded or published.
- **Sanitization & Isolation:** Strips `<script>` / event-handler XSS from rich-text blocks, enforces `http(s)://` on external links, enforces enrolment/preview checks, and isolates institution-scoped courses.

### D. Frontend Interfaces
- Web Student Catalogue: `apps/public-web/src/components/learning/CourseCataloguePage.tsx`
- Web Tutor Content Studio: `apps/public-web/src/components/tutors/TutorCourseContentManager.tsx`
- Web Admin Moderation Console: `apps/admin-web/src/components/learning/AdminLearningContentConsole.tsx`
- Flutter Student Catalogue & Syllabus Preview: `apps/student-mobile/lib/features/learning/course_catalogue_screens.dart`

## 2. Verification Pending Live Environment
- Applying `infra/database/migrations/0024_edu031_learning_content_catalogue.sql` against live Supabase/PostgreSQL (blocked locally because `psql`/`docker` are unavailable).
- Staging UI walkthrough with seeded data.
