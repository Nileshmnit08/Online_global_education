# EDU-WEB-036 — Parent Live Classes: implementation

Date: 2026-12-15. Base commit: `62e5446`. **Local only: not committed, pushed or deployed. No migration, no
production data change, no new provider.**

## What parents get

- `/parent/live-classes`: a child selector (all, one or several), four counts (today, upcoming,
  completed, cancelled), the tabs Today / Upcoming / Completed / Cancelled / All history, paged class
  rows and a details dialog with the schedule history.
- Parent dashboard: a Classes panel with the next class and upcoming count for each child, recently
  cancelled (last 14 days) and recently completed classes.
- The "Coming soon" badge is gone for parents only. Student, tutor and admin live-class pages are
  unchanged.

## API (read only)

| Route | Purpose |
| --- | --- |
| `GET /api/v1/parents/me/children/classes` | List. `studentId` (one or several), `tab`, `status`, `courseId`, `timezone`, `page`, `limit` (max 100). |
| `GET /api/v1/parents/me/children/classes/summary` | Per-child counts and next class, courses, recent completed and cancelled. |
| `GET /api/v1/parents/me/children/:studentId/classes/:classId` | One class with history. |
| `GET /api/v1/parents/me/children/:id/calendar` (existing) | `scheduledClasses` now holds real upcoming classes instead of `NOT_INTEGRATED`. |

Item fields: class ID, child ID and name, title, course, tutor name, start, end, time zone, status,
`inProgress`, `awaitingReview`.

## Relationship mapping

`parent user → student_guardian_relationships (ACTIVE) → VIEW_ENROLMENT granted → student_id →
live_class_participants (STUDENT) → live_classes → courses, tutor participant → user_profiles,
live_class_events`

## Code

| Area | Change |
| --- | --- |
| `services/api/src/modules/parents/classes/` | New service, controller, query DTO. |
| `parents.module.ts` | Registers them; the class schedule stub is replaced. |
| `classes/tabs.ts` (new), `classes.service.ts` | The tab rules and the `0033` check moved to one shared file. Behaviour unchanged. |
| `apps/web/src/components/parent/` | `classes.tsx`, `class-overview.tsx`, `class-states.tsx`. |
| `apps/web/src/lib/parentClasses.ts` | Types and request helpers. |
| Parent section and dashboard pages, `lib/nav.ts`, `live-classes.tsx` | Wiring; unused parent copy removed. |
| Tests | New database, unit, mocked and browser tests; parent removed from the EDU-WEB-030 "coming soon" test. |

`classes.service.ts` also holds the uncommitted EDU-SEC-031 changes. The two sets of edits are in
different places and need to be staged separately if released separately.

## Page states

| State | When |
| --- | --- |
| Loading | Request in progress. |
| No child linked | No `ACTIVE` link. |
| Not shared | `VIEW_ENROLMENT` withdrawn. No counts shown. |
| "No classes scheduled yet" | Only after a successful answer with none. |
| Unavailable | API answers 503 (`0033` not applied). No zeros. |
| Error, with retry | Any other failure. |

## Limits

- No Join button: there is no guardian-access policy, and the virtual classroom is not built.
- Attendance is not recorded anywhere for classes; the dialog says so.
- The mockup's module name, grade, photos and thumbnails are not shown: the data does not exist.
- The details open in a dialog rather than a side panel, matching parent assignments.

## Before release

1. Confirm `0033_class_sessions.sql` is applied to the target database. I could not check. Without it
   the page says schedules are not available. Applying it needs your separate approval.
2. Deploy API and web together. An old API has no parent class routes.
3. Screenshots: `docs/frontend/screenshots/edu-web-036-{upcoming,details,dashboard,mobile}.png`.
