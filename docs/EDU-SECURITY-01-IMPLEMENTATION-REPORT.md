# EDU-SECURITY-01 Implementation Report

**Date:** 13 December 2026. No database migration, storage change, commit, push or deployment.

## Changes

| File (`services/api/src/modules`) | Change |
|---|---|
| `learning-content/learning-content.repository.ts` | A tutor belongs to a course only through: expertise naming that course; an instructor assignment to a group for that course; or a subject-instructor entry naming that course. Group assignments must be active, started, not ended, and the group not archived |
| `tutors/tutors.service.ts` | Tutors can no longer set `courseId` on their own expertise (403) |
| `learning-content/learning-content.service.ts` | Only your own file can be attached to a lesson (administrators excepted) |
| `assignments/assignments.service.ts` | Only your own file can be handed out with an assignment (administrators excepted) |

Student and administrator permissions are unchanged by this sprint. All checks use stored records; an ID sent by the browser only selects what is then checked.

## Behaviour changes to check before deploying

1. **Group instructors keep access only if the group has a course** (or a subject entry naming one). Groups with no `course_id` now grant nothing.
2. A group instructor without a tutor profile still has no access, as before.
3. Subject instructors (`group_subjects`) now have access to the course they are named for.
4. Tutors cannot pick a course in their own expertise. Administrators assign courses.

## Action for you: existing self-assigned courses

Rows a tutor created before this fix **still grant access**, and the table does not record who created them. Please review this list on the live database (read-only) and remove any you did not approve:

```sql
select u.email, c.title, e.created_at
from tutor_subject_expertise e
join tutor_profiles p on p.id = e.tutor_id
join users u on u.id = p.user_id
join courses c on c.id = e.course_id
order by e.created_at desc;
```

## Also still in the working tree

The EDU-WEB-019-UPLOAD-01 containment (file access rule, attachment ownership, refused completion, no default secret). EDU-WEB-018 files were not edited in this sprint.
