# EDU-WEB-025 Class Scheduling, Booking & Live Sessions: Security Report

Checked on throwaway local PostgreSQL only. The live database was not accessed. This report describes security behaviour; keep it out of the public repository.

## The brief's ten tests

"DB" is `classes/tests/classes.db.spec.ts`; "HTTP" is `e2e/classes-seeded.spec.ts` against a running API.

| # | Requirement | How it is enforced | Checked by |
|---|---|---|---|
| 1 | Student isolation | Every query is combined with the caller's own participant row; another person's class answers 404 | DB, HTTP |
| 2 | Tutor isolation | Same, by the tutor profile found from the signed-in user | DB, HTTP |
| 3 | No classes for unauthorised students | Course must be one the tutor teaches; student needs an active enrolment and account | DB, HTTP |
| 4 | Students cannot manipulate tutor IDs | The named tutor must be approved, published and teaching that course; a different student ID is refused | DB, HTTP |
| 5 | Unauthenticated blocked | Global JWT guard | HTTP (401) |
| 6 | Admin checks on the server | Admin routes require `SUPER_ADMIN` or `PLATFORM_ADMIN` | HTTP (403 for student and tutor) |
| 7 | Meeting links not exposed | See below | DB, HTTP |
| 8 | Cancelled classes cannot be joined | The server sends no link and `canJoin: false` | DB, HTTP, browser |
| 9 | Concurrency cannot bypass conflicts | Transaction with advisory locks on both user IDs, taken in a fixed order; slot re-checked inside | DB (four rounds, tutor and student), HTTP (one simultaneous pair) |
| 10 | Ownership checked on every request | Each detail and write loads the row through the caller's scope | DB, HTTP |

## Meeting links

- Accepted only as `https` without a user name or password, checked by the API and by a database constraint.
- The tutor sees the link. The student receives it only from 15 minutes before the start until the end. Administrators never receive it. A cancelled class returns none.
- Never written into a notification or the history.
- Join opens in a new tab with `noopener noreferrer`.

The join window controls when this platform reveals the link. It cannot control the meeting room itself: a student who has seen the link can reuse or forward it. Tutors should use their meeting tool's waiting room or passcode. The platform does not check which site the link points to.

## Other controls

- Request bodies are whitelisted; unknown fields such as `status` are refused.
- Writes are limited to 30 a minute per caller.
- Administrator-only filters are refused for students and tutors, so filters cannot widen what a caller sees.
- Cancel and complete change the row only while it is still scheduled.
- Migration 0033 enables row level security with no policy on the three class tables and drops the permissive policy on `live_classes`, so only the API can read or write them.

## Residual points

1. The locks protect bookings made through this API. A direct database write is not covered; there is no exclusion constraint on overlapping times.
2. The availability rules are read just before the locked transaction. A tutor changing availability in that instant could let a booking through under the previous rules. Overlaps with other classes are still checked under the lock.
3. A meeting link saved at the same moment as a cancellation can be stored on the cancelled class. It is not shown to anyone.
4. Cancellation and reschedule reasons are free text visible to the student, tutor and administrators.
