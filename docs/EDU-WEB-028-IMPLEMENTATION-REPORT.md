# EDU-WEB-028 — Implementation Report

Admin course creation and curriculum management, built on the existing schema, models, APIs and screens. **No migration, no new database field, no new storage, no new status name.** Uncommitted: this sprint is not approved for commit.

## What changed

### API (`services/api`)
| Area | Change |
|---|---|
| Admin courses | `GET /admin/courses/tutors` (tutors who may be assigned, with expertise, approved services, courses and weekly availability). List filters by level and tutor, and by `IN_REVIEW`. Summary adds courses under review and total enrolments. Detail returns each lesson's required flag and resource links. |
| Tutor assignment | A new tutor must be approved, with an active account and a live tutor role. Changes are audited as `COURSE_TUTOR_CHANGED` with previous and new tutor. |
| Review | One shared mapping between the API's decision names and the values the database accepts. Publishing closes the version's pending reviews. A version already in review cannot be submitted again. |
| Curriculum | Lesson reordering runs in one transaction that respects the unique position index. Module and lesson reorders are audited. |

### Web (`apps/web`, admin portal)
| Screen | Change |
|---|---|
| Course list | Statistics for Under review and Total enrolments; subject, level and tutor filters; Under review status. |
| New course | Four steps: basic information, academic information, tutor, review and save. A draft can be saved from any step. |
| Tutor assignment | Dialog showing each eligible tutor's expertise, services, courses and availability. |
| Course page | Submit for review; completion rule in words ("1 required lesson (of 2)"). |
| Curriculum builder | Module and lesson descriptions, required-to-complete flag, up and down reordering, `https` resource links. |
| Preview | Shows the descriptions and resource names. |

Approving and rejecting stay in the existing console (`/admin/content`), linked from the course page.

## Defects found and fixed (both existed before this sprint and are in the deployed code)
1. **Submit for review always failed on a real database.** The code wrote a value (`PENDING`) that the table's check constraint rejects. The in-memory tests could not see this.
2. **Reordering lessons would fail on a real database** because of the unique index on (module, position).

## Existing screens checked, not rebuilt
- Public `/courses` and course page: published courses only, with subject, level, duration, lessons, tutors and enrolment.
- Tutor `/tutor/courses` (delivered in EDU-WEB-026).

## Existing rules kept
- Only a draft course can be edited, so changing the tutor of a published course means unpublishing it first.
- A published version is immutable; changes go into a new draft copy.
- Completion means finishing all required lessons.

## Deferred (needs schema or storage approval)
Short description, target audience, skills covered, expected outcomes, course-level learning objectives, enrolment open/closed switch, thumbnails.

## Not built
- A grid view of the course list (noted in the audit plan; the brief did not require it).
- A "visible to everyone" setting. The database allows only `PUBLIC_PREVIEW`, `ENROLLED_ONLY` and `INSTITUTION_ONLY` for access rules; visibility remains publication state plus free-preview lessons.
- File uploads for resources (no approved storage).

## Release
Nothing to migrate for this sprint. The API and web app must be released together.
