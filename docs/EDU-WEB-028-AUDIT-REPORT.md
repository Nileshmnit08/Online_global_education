# EDU-WEB-028 — Audit Report

Admin course creation and curriculum management. Read-only audit of the repository; no course code was changed. The live database was not accessed.

## Verdict on the stop condition

Admin authentication and course authorization work, so the sprint is not blocked. Ownership is enforced on the server, and a tutor cannot assign themselves to a course (`addExpertise` refuses a `courseId`). One public data leak was found (finding S1).

## Already built

| Area | What exists |
|---|---|
| Admin API `/admin/courses` | Summary, options, list (search, status, subject, category, paging), detail with readiness, create, update, publish, unpublish, archive, enrolments. SUPER_ADMIN and PLATFORM_ADMIN only. Changes are audited in `content_audit_logs`. |
| Curriculum API | Versions (draft, in review, published, archived), module and lesson create, edit, delete and **reorder**, content blocks, resources, submit for review, approve, reject, publish. Published versions are immutable; a new draft is a clone. |
| Admin web | `/admin/courses`, `/new`, `/[courseId]`, `/[courseId]/preview`: list with four statistics, one-page course form, curriculum editor, publication panel, enrolment records. |
| Ownership | `tutorCourseIds`: expertise assignment, group instructor or group subject. |
| Public catalogue | `/courses` uses `/courses/catalogue`, published only for the public. |
| Enrolment | Refused unless the course is PUBLISHED. |

## Security findings

| # | Severity | Finding |
|---|---|---|
| S1 | High | `GET /api/v1/academic/courses` is public and has no status filter. Anyone can list draft and archived courses with their descriptions. |
| S2 | Medium | Tutor assignment accepts any tutor profile. The server does not require an active account or approved verification. |
| S3 | Low | Reassigning a course deletes the previous tutor's expertise rows for it, so that history is lost. |

## Gaps against the brief

| Brief item | State |
|---|---|
| Statistics: Under Review, Total Enrollments | Not in the summary. Both can be derived from existing tables. |
| Filters: level, tutor | Missing. |
| Multi-step wizard | Missing; the form is one page. |
| Reorder modules and lessons | API exists, no screen control. |
| Lesson and module descriptions, learning resources | Columns and API exist; the admin screen does not offer them. |
| Tutor expertise, services and availability when assigning | Not shown. |
| Visibility | `content_access_rules` exists (access type, enrolment required, previews); no screen. |
| Completion requirements | Existing rule is mandatory lessons; editable per lesson in the API. |
| Submit for Review | Exists at version level; not in the admin screens. |

## Needs a database change (not made)

The `courses` table has no column for: short description, thumbnail, course-level learning objectives, target audience, skills covered, expected outcomes, or an enrolment open/closed switch. Category is the subject's category, not its own record.

Thumbnails are out regardless: the only storage adapter is a mock, and the brief allows an upload only with secure storage.

## Plan without a migration

1. Fix S1, S2 and S3.
2. Dashboard: the two missing statistics, level and tutor filters, grid view.
3. Wizard over the existing endpoints: basic information, structure, tutor, settings, review. The academic-information step is limited to prerequisites and lesson outcomes.
4. Curriculum builder: reorder controls, descriptions, links to resources.
5. Tutor assignment dialog with expertise, services, assigned courses and availability; eligibility checked on the server.
6. Check the tutor course pages and public catalogue against the brief; add only what is missing.
