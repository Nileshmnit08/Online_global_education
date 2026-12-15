# EDU-WEB-036 — Parent Live Classes: security

Date: 2026-12-15.

## Controls

| Requirement | How it is met | Checked by |
| --- | --- | --- |
| Signed-in parents only | Global JWT guard; `PARENT`, `PLATFORM_ADMIN`, `SUPER_ADMIN` roles. Administrators have no child links, so they get nothing here. | 401 / 403 tests |
| Only verified children | Children come from the signed-in user's `ACTIVE` relationships with `VIEW_ENROLMENT` granted. | Database tests |
| Frontend child IDs not trusted | Each ID is matched to that list; one bad ID in a list refuses the request. | 403 tests |
| No unrelated sessions | The query requires the child as `STUDENT` participant. Another family's or a sibling's class under an allowed child ID is 404. | Database tests |
| No join credentials | The response is built field by field: no meeting URL, link flag, join flag or provider. | Payload scan in API and browser tests |
| No impersonation | Parent gets 403 on student and tutor class routes. | Tests |
| Read only | Only `GET` routes exist. | 404 / 403 tests |
| Withdrawal takes effect at once | Permission and link are read on every request. | Revocation test |
| Audit trail | Access logged per child, resource type `CLASSES`. | Database test |

## Deliberately withheld from parents

Cancellation and reschedule reasons, the names of who acted, meeting-link history events and the class
description. All are free text or details between tutor and student. If parents should see reasons,
that is a product decision; it is a small change.

## Remaining risks

- **Class title is free text.** The brief requires it. A link typed into a title would reach a parent,
  as it already reaches anyone who sees the class. Refusing links in titles would be a separate change.
- **`0033` enables row security with no policy.** Isolation is enforced in the API, as for the other
  class readers. No policy was changed.
- **Default access.** `VIEW_ENROLMENT` is granted by default when a link is verified, so existing
  linked parents see schedules on release. This follows the existing parent calendar rule.
- **EDU-SEC-031 is not on `main`.** Its join-authorisation fix for students and tutors is still
  uncommitted. This feature does not depend on it, but it is still outstanding.
- The older `isParentAuthorizedForStudent` check found in EDU-WEB-035 still fails open. This feature
  does not use it.
