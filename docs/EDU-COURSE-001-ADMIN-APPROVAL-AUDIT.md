# EDU-COURSE-001 — Admin Approval Readiness Audit

**Date:** 2026-12-15

## Existing Admin Capabilities

- **Backend:** `CourseAdminController` (`/api/v1/admin/courses`) + `LearningContentController` (`/api/v1/content/reviews`, `/approve`, `/reject`, `/publish`, `/archive`, `/audit-logs`) already provide the core moderation persistence (`ContentPublicationReview` & `ContentAuditLog`).
- **Frontend:** `/admin/courses` currently manages admin-created courses (`wizard.tsx`, `editor.tsx`, `list.tsx`), **without** a dedicated Pending Course Approval Queue or 9-section Review Details screen.

## Gaps to Address in EDU-COURSE-003

1. Distinguish `CHANGES_REQUESTED` (returns to tutor with required feedback) from `REJECTED` (terminal for that submission) in `LearningContentService` & `review-decision.ts`.
2. Add Admin Approval Queue UI (`/admin/courses` Approvals tab + `/admin/courses/[courseId]/review`) displaying course overview, tutor profile, outcomes, curriculum, resources (`CLEAN` scan badge), assessments, AI quality report, and submission history.
3. Enforce **separate** `Approve` and `Publish` buttons in the UI and backend (`publishCourseVersion` requires `APPROVED` status).
