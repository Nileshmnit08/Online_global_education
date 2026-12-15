# EDU-COURSE-003 — Pre-flight audit and root causes

## Lifecycle as it existed (read from code, then checked on a real database)
- States live on `course_versions.status`: `DRAFT → IN_REVIEW → APPROVED → PUBLISHED → ARCHIVED`. `courses.status` is separate (`DRAFT/PUBLISHED/ARCHIVED`) and is what student discovery filters on.
- Review records: `content_publication_reviews` (stored decision `IN_REVIEW/APPROVED/REJECTED`, read as `PENDING`).
- Endpoints: tutor `POST /tutors/me/courses`, `POST …/:id/submit`; reviewer `GET /content/reviews`, `POST /content/:id/approve|reject`; publication `POST /admin/courses/:id/publish` (sets course + version) and `POST /courses/:cid/versions/:vid/publish` (version only). Roles guard all admin routes; approve/reject refuse the submitter.
- **No `CHANGES_REQUESTED` or `REJECTED` version state exists.** A rejection returns the version to `DRAFT` with the review marked `REJECTED`. No schema change was made.

## Defects found by running the real stack (none visible to mocked tests)
| # | Defect | Effect | Fix |
|---|---|---|---|
| D1 | Builder wrote `academic_units.unit_type='OUTCOMES'`, which the CHECK constraint (migration 0008) forbids | `POST /tutors/me/courses` returned **500** whenever learning outcomes were sent | Use `CHAPTER` (allowed). Trade-off: the outcomes container is stored as a chapter-type unit |
| D2 | Builder modules were saved without `courseId`, `sequenceNumber`, `createdBy` | Existing edit/add-content routes answered "Module not found": a tutor could not edit their own draft | Write the same fields `LearningContentService.createModule` writes |
| D3 | Builder lessons never had content, and the UI had no field for it | Readiness check ("Lesson has no content") made every builder course **unsubmittable** | Lesson text is stored as a TEXT block; builder gets a "Lesson content" field |
| D4 | Tutor submit did not check the version state | Repeat submit created a **second pending review** | Only `DRAFT` can be submitted (409 otherwise), as the existing `submit-review` route already did |
| D5 | `assertVersionEditable` blocked only PUBLISHED/ARCHIVED | Tutor could change lessons while **in review or after approval** | IN_REVIEW and APPROVED are also immutable (409) |
| D6 | No tutor-readable review result | Tutor could not see changes requested or reviewer feedback | Added `GET /tutors/me/courses/:id/review-status` (own course only); `CHANGES_REQUESTED` is derived, not stored |
| D7 | Admin publish silently approved a pending review | Approval and publication collapsed into one step; submitter≠reviewer rule bypassed | Publish returns 409 for an `IN_REVIEW` version; approve first |
| D8 | Version-level publish accepted any state and left the course `DRAFT` | Unapproved content could be published; course/version out of sync | Requires `APPROVED` |
| D9 | Admin UI had Publish but no Approve / Request changes | Tutor submissions could not be acted on in the UI | Review panel added to the course editor (existing endpoints) |

## Behaviour change to confirm
D7 changed behaviour that an existing test (`course-management.db.spec.ts`) encoded on purpose ("publishing answers the review"). I updated that test to approve first. If you prefer the old shortcut, revert D7 and the test edit together.
