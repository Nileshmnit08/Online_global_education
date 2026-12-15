# EDU-WEB-025 — Class History Implementation

The base system is described in `EDU-WEB-025-IMPLEMENTATION-REPORT.md` (commit `bd90b63`). This covers the fixes made against this brief. They are **not committed, pushed or deployed**.

## Changes

| Gap | Change |
|---|---|
| G1 | Upcoming now means scheduled and not yet ended. "Not yet marked" means ended and not confirmed. Upcoming, Completed, Cancelled and Not yet marked add up to All History. |
| G2 | All History tab for every role. The page opens on Upcoming (All History for administrators). Today stays as an extra tab. |
| G3 | Students get search and a tutor filter; tutors get search. Filter lists come from the caller's own classes. A Total classes figure was added. |
| G4 | The brief's loading, empty, error and unavailable wording. A failed request never shows the empty message. |
| G5 | Duration on each card. |
| G6 | Add to calendar on an unfinished class. The meeting link is left out of the file. |

## APIs

- Added: `GET /api/v1/students/me/classes/filters` and `GET /api/v1/tutors/me/classes/filters`.
- Changed: the list accepts `q` for students and tutors, and `tutorId` for students. `studentId` remains administrator-only. All filters only narrow the caller's own rows.
- Changed: the meaning of `tab=upcoming` and `tab=review`, and the matching summary figures.

## Files

- API: `modules/classes/classes.service.ts`, `classes.controller.ts`, `tests/classes.db.spec.ts`.
- Web: `components/classes/{list,detail,shared,calendar,dashboard}.tsx`, `lib/classes.ts`.
- Tests: `tests/classes.test.ts`, `e2e/{tutor-schedule,mocked,classes-seeded,tutor-seeded,tutor-schedule-seeded}.spec.ts`.

## Database

No new migration. The class system still needs `infra/database/migrations/0033_class_sessions.sql`, which is **not applied**.

**Preflight (read-only, expect 0):**

```sql
select count(*) from live_classes c where not exists (select 1 from tutor_profiles t where t.id = c.tutor_id);
```

**Impact:**

- Removes no table, column or row. Runs in one transaction and is safe to run twice. Aborts if the preflight is not 0.
- Repoints `live_classes.tutor_id` to `tutor_profiles`.
- Adds description, time zone, meeting link, cancellation reason and creator columns, and value checks. Existing rows must have a status of SCHEDULED, COMPLETED or CANCELLED and an end after the start, or the transaction rolls back.
- Adds the `live_class_events` table.
- Enables row level security with no policy on the three class tables and drops the old tenant policy, so only the API can read or write them.

Until it is applied, the class endpoints answer 503 and the screens say class history is temporarily unavailable.

## Remaining blockers

1. Migration 0033 needs approval and must be applied by hand before release.
2. The commits and these fixes need approval to push, which deploys.

## Not built from the mockup

Side panel (details open on their own page), course images, topics, subject and grade tags, and the three summary panels below the list (the tabs and figures cover them).
