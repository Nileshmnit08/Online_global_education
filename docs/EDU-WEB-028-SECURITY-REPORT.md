# EDU-WEB-028 — Security Report

Evidence is from `course-management.db.spec.ts`, run against the real schema on a throwaway PostgreSQL, unless another source is named. The live database was not used.

## The brief's ten checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Unauthenticated users cannot create courses | Pass | 401 on create, list and tutor list; no row written. |
| 2 | Students cannot use admin course APIs | Pass | 403. |
| 3 | Tutors cannot create unauthorized courses | Pass | 403; no row written. |
| 4 | Tutor A cannot edit Tutor B's course | Pass | A tutor not assigned to the course gets 403 on module and lesson create, edit, reorder, delete and submit for review. After reassignment the former tutor gets 403. |
| 5 | Only authorized administrators publish | Pass, with limitation L1 | Tutors and students get 403 on approve and both publish routes. |
| 6 | Drafts are not public | Pass | 403 for a visitor; absent from the public catalogue (browser test). |
| 7 | Archived courses cannot be enrolled in | Pass | New enrolment refused; content refused to a non-enrolled learner. |
| 8 | Course IDs cannot bypass ownership | Pass | The checks in row 4 use the real IDs of another tutor's course. |
| 9 | Existing enrolments are protected | Pass | Enrolled learner keeps access and progress through a new version, tutor reassignment, unpublish and archive. |
| 10 | Admin operations are auditable | Pass | Create, publish, archive, reorder, reject and tutor change found in `content_audit_logs`. |

## Audit findings

| # | Finding | State |
|---|---|---|
| S1 | `GET /api/v1/academic/courses` exposed drafts and archived courses | Fixed and committed separately (`230d98b`). **Still present on the live site until that commit is released.** |
| S2 | Any tutor profile could be assigned | Fixed: approved, active account, live tutor role. |
| S3 | Reassignment lost the previous tutor | Fixed: recorded in the audit log. |

## Input and output
- Resource links: the API (unchanged) accepts only `http` and `https`, so `javascript:` and `data:` links are refused. The admin screen asks for `https`.
- The tutor list is limited to SUPER_ADMIN and PLATFORM_ADMIN.
- No secrets, credentials or environment files were added.

## Limitations
- **L1 (existing):** `ACADEMIC_MANAGER`, `CONTENT_MANAGER` and `INSTITUTION_ADMIN` can publish course versions through the learning-content API. Changing this is a policy decision.
- **L2 (existing):** a tutor with no professional display name is listed by email address on admin screens.
- **L3:** tutor eligibility is checked when a tutor is assigned. A tutor suspended later keeps the course link until an administrator changes it; meanwhile the suspended account cannot sign in or use an existing token.
