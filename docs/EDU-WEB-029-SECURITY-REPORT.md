# EDU-WEB-029 — Security Report

Evidence is from `course-discovery.db.spec.ts` against the real schema on a throwaway PostgreSQL unless another source is named. The live database was not used.

## Findings fixed (tests failed before the fix, pass after)

| # | Severity | Finding | Fix |
|---|---|---|---|
| F1 | High | Anyone could read, on preview lessons, resource records marked tutor-only, admin-only or enrolled-only, with storage keys, checksums and owner IDs | Visitors get only `PUBLIC_PREVIEW` material; storage, owner and institution fields removed |
| F2 | High | Enrolled students received tutor-only and admin-only resources, with signed links for stored files | Filtered on the server before any link is signed |
| F3 | Low | Creator user IDs in public course content | Removed for anyone who cannot edit the course |

**F1 and F2 are still present in the deployed code until this change is released.**

## The brief's ten checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Public cannot access drafts | Pass | Absent from catalogue even with `status=DRAFT`; 403 by ID |
| 2 | Public cannot access archived courses | Pass | Same |
| 3 | No enrolment in unpublished courses | Pass | 400 for draft and archived |
| 4 | Student A cannot reach B's enrolment | Pass | Absent from B's list; B cannot open or cancel it |
| 5 | Duplicate enrolment prevented | Pass | 409, one row |
| 6 | Course IDs do not bypass authorization | Pass | Draft and archived IDs refused |
| 7 | Protected lesson content before enrolment | Pass | 403 on locked lessons; no blocks or resources in the tree |
| 8 | Tutor private information | Pass | No email or user ID in the public profile |
| 9 | Admin course operations protected | Pass | 403 for a student; also EDU-WEB-028 tests |
| 10 | Payment restrictions | Not applicable | No payment exists in enrolment |

## Access rule now applied to resources

| Who | May receive |
|---|---|
| Visitor or student not enrolled (preview lessons) | `PUBLIC_PREVIEW` |
| Enrolled student | All except `TUTOR_ONLY` and `ADMIN_ONLY`; `INSTITUTION_ONLY` only for that institution |
| Assigned tutor, administrator | Everything (unchanged) |

**Behaviour change:** links added from the admin screen are `ENROLLED` by default, so visitors no longer see them on preview lessons. Preview text is still visible.

## Remaining limitations
- `GET /resources/:id`, for a signed-in user already allowed to open the file, still returns the full record including its storage key.
- The public tutor profile returns expertise and service records as stored, including course IDs that may belong to unpublished courses (the courses themselves stay refused).
- Tutor search results can be up to 60 seconds out of date, including after a tutor is unpublished; the profile page itself is immediate.
