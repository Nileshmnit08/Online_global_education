# EDU-SEC-031 — Implementation: Live Class Join Authorization

Date: 2026-12-15. Local changes only. No migration, schema, RLS, configuration or production change. Nothing committed, pushed or deployed.

## Approach

Booking and joining now ask one method, `ClassesService.eligibility()`. No second authorization system was added.

## Authorization rules

A signed-in participant is given a meeting link only when all of these hold:

1. Valid session and `ACTIVE` account (JWT guard).
2. The right role (role guard), and the class is their own.
3. Class status is `SCHEDULED` and it has not ended.
4. Tutor is `APPROVED`, has an `ACTIVE` account and is still assigned to the course.
5. Student has an active enrolment in the course and an `ACTIVE` account.
6. Students only: from 15 minutes before the start.

A class with no course or no student cannot be joined. Administrators are never given the link. The tutor may change the link only when rules 1 to 5 hold.

## Responses

| Case | Response |
|---|---|
| No, invalid, expired or revoked sign-in; suspended account | 401 |
| Wrong role | 403 |
| Ineligible tutor changes or clears the link | 403, "Joining is no longer available for this class" (same text for every reason) |
| Not your class | 404 |
| Your class, but no longer eligible | **200**, `meetingUrl: null`, `canJoin: false`, `joinBlocked: true` |

The last row is deliberate. These endpoints also serve class history, which a participant keeps. There is no separate join request to refuse. A provider token endpoint (EDU-WEB-031) should answer 403, using the same rules.

`joinBlocked` is a new response field, not a database column.

## Behaviour changes

- Booking and rescheduling now also refuse a tutor whose account is suspended.
- Tutors no longer receive the link for completed or ended classes.
- The class card and detail page show "Joining is not available" for a blocked class.

## Files changed by this sprint

| File | Change |
|---|---|
| `services/api/src/modules/classes/classes.service.ts` | Shared eligibility; link gated in responses and on change |
| `services/api/src/modules/classes/tests/classes-access.db.spec.ts` | New, 11 tests |
| `apps/web/src/lib/classes.ts` | `joinBlocked` field |
| `apps/web/src/components/classes/shared.tsx`, `detail.tsx` | Blocked message |
| `apps/web/e2e/tutor-schedule.spec.ts` | One browser test |

`classes.service.ts`, `shared.tsx`, `detail.tsx` and `classes.ts` already held uncommitted class history fixes. Committing this fix alone needs the changes separated by hunk.

## Remaining risks

| Risk | Note |
|---|---|
| A link already copied still works | Needs per-person provider tokens (EDU-WEB-031) |
| A page already open can show the link until it reloads | Same limit |
| The live site still has the old code | Until you approve commit and deploy |
| An ineligible tutor can still cancel a class or mark it completed | Not part of joining; marking completed creates a record, so it deserves a decision |
| Removing only a tutor's `TUTOR` role does not block the student's link | The tutor is refused (403); suspend approval or account to block both |
| Archiving a course does not block joining | Not part of the booking rules either |
| A suspended-account tutor may still be listed for booking | Booking is then refused |
| `live_class_attendance` has no row level security | Unused table; belongs to migration 0034 |
