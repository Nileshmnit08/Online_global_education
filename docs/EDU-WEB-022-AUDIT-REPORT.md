# EDU-WEB-022 Admin Academic Management: Audit Report

Date: 2026-12-14. Written before 022 code. The live database was not accessed.

## Gate decision: proceed

| Stop condition | Finding |
|---|---|
| Admin authentication or authorization insecure | No. Roles and account status are read from the database on every request; sessions can be revoked; self-registration cannot create an admin; only a super admin can grant super admin |
| Tutor ownership not enforced | No. Closed and tested in EDU-WEB-021 |
| Student records not tied to users | No, in the repository (migration 0030). **Live state of 0030 is unverified** |
| Assessment data unreliable or exposing answers | No. Hardened in EDU-WEB-019 |
| Dependencies incomplete | No. 015 to 021 are implemented and tested locally. **020 and 021 are uncommitted and not deployed; migration 0031 is not applied to live** |

## Existing functionality

| Need | Already there |
|---|---|
| Course list, detail, curriculum, enrolments, publish, unpublish, archive | `/api/v1/admin/courses` and `/admin/courses` (015) |
| Assign a tutor | Course edit (`tutorId`), draft courses only |
| Dashboard counts | `/api/v1/admin/courses/summary` |
| Account list and status change | `/api/v1/admin/users` and `/admin/users` |
| Content review approve and reject | `/api/v1/content/...` |
| Certificates: search, filter, detail, revoke with reason, history | `/api/v1/admin/certificates` and `/admin/certificates` (020) |
| Tutor verification, services, publications, reviews, leave | `/admin/users` tabs |

**Missing:** student and tutor academic views, a course-enrolment overview, academic performance figures, and dashboard counts for enrolments, completions and assignment reviews.

## Findings

1. **Permission-guarded admin APIs have no grants.** No migration gives any permission to a role, so account status, groups, calendar, academic master data and pathway enrolments work for super admins only. 022 does not widen this. New screens use the super admin and platform admin role rule of 015 and 020.
2. **Pathway-enrolment admin APIs trust an `x-institution-id` header from the browser.** Not exploitable today because of finding 1. It must be fixed before any institution admin is granted `enrolment.manage`. 022 does not use these APIs.
3. **Account status change has no safeguard** against suspending yourself. To be fixed in 022.
4. **Course admin shows expertise-assigned tutors only**, so tutors assigned through a group are invisible, and reassigning a course does not remove their access. New views use the full rule.
5. **Tutor assignment is limited to draft courses** by the existing editing rule. Not changed.

## Plan

Read-only endpoints under `/api/v1/admin/oversight`; reuse existing writes (course edit, account status, review decision, certificate revocation). No new enrolment actions, approval states, migrations or dependencies.
