# EDU-COURSE-001 — Course Lifecycle & Versioning Architecture

## 1. Proposed 8-State Lifecycle

| Status | Meaning | Who Can Trigger | Validation Required | Reversible? | Notification & Audit |
|---|---|---|---|---|---|
| `DRAFT` | Tutor preparing course/version | Tutor (owner) / Admin | Title & basic metadata | Yes | `CREATE_DRAFT_VERSION` |
| `AI_REVIEW` | Advisory AI quality check running | Tutor (owner) | Draft exists | Yes (returns to `DRAFT`) | `AI_QUALITY_REVIEWED` |
| `SUBMITTED` (`IN_REVIEW`) | Waiting for Admin review | Tutor (owner) | `readinessIssues()` = `[]` | Yes (on decision) | Notify Admins; `SUBMIT_CONTENT_REVIEW` |
| `CHANGES_REQUESTED` | Admin requested corrections | Reviewer Admin (`!== submittedBy`) | Non-empty feedback required | Yes (tutor edits/resubmits) | Notify Tutor; `REQUEST_COURSE_CHANGES` |
| `APPROVED` | Admin approved course | Reviewer Admin (`!== submittedBy`) | Pending review exists | Yes (before publish) | Notify Tutor; `APPROVE_CONTENT` |
| `PUBLISHED` | Live in student discovery | Admin (explicit separate action) | `status === 'APPROVED'` + `readinessIssues()` = `[]` | Yes (via `ARCHIVED` / unpublish) | Notify Tutor; `PUBLISH_COURSE_VERSION` |
| `REJECTED` | Admin rejected submission | Reviewer Admin (`!== submittedBy`) | Rejection reason required | Clone to new `DRAFT` | Notify Tutor; `REJECT_CONTENT` |
| `ARCHIVED` | Withdrawn from new discovery | Admin | Currently `PUBLISHED` / `APPROVED` | Yes (Admin restore) | `ARCHIVE_COURSE_VERSION` |

## 2. Course Versioning Policy (Stage 7)

- **Existing Support:** `CourseVersion` (`versionNumber`, `status`, `publishedAt`, `createdBy`) and `StudentCourseProgress` already model versioned courses!
- **Recommended Rules:**
  1. Never mutate a `PUBLISHED` `CourseVersion` in place; tutor edits on a published course call `POST /courses/:courseId/versions` (`cloneFromVersionId`) to create `v(N+1)` in `DRAFT`.
  2. Existing enrolled students continue learning on their enrolled `PUBLISHED` version without disruption.
  3. Admin reviews and explicitly publishes `v(N+1)`, transitioning `v(N)` to `ARCHIVED` (historical) while preserving all student progress and certificates.
