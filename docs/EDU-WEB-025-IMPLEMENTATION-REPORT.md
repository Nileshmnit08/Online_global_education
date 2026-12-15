# EDU-WEB-025 Class Scheduling, Booking & Live Sessions: Implementation Report

Nothing has been committed, pushed or deployed, and no migration has been applied to a hosted database.

## Before releasing

**Apply `infra/database/migrations/0033_class_sessions.sql` first.** Pushing to `main` deploys. If the code is deployed before the migration, the class endpoints answer 503 and the class screens show that scheduling is unavailable. Read-only preflight (expect 0):

```sql
select count(*) from live_classes c where not exists (select 1 from tutor_profiles t where t.id = c.tutor_id);
```

The migration runs in one transaction, removes no table, column or row, and is safe to run twice. It aborts if the preflight is not 0.

## What was built

- A class is a saved `live_classes` row with one tutor and one student participant. The existing 0001 tables are reused; the only new table is `live_class_events` (history).
- Students book a free slot. Tutors create a class for a student enrolled in a course they teach. Administrators view, search, reschedule and cancel.
- Slots come from the existing availability calculation, which is unchanged, minus both people's other classes, with the tutor's buffer, daily limits, consecutive limit, booking window and (for students) notice period.
- Every booking and reschedule re-checks the slot while holding a database lock on the tutor and the student.
- Meeting link: the tutor pastes an `https` link from their own meeting tool. No video provider and no new paid service.
- Notifications for scheduled or booked, rescheduled, cancelled and meeting details changed, plus a reminder for classes in the next 24 hours.

## Lifecycle

| Status | How it is reached | Notes |
|---|---|---|
| Scheduled | Booking or creation | Shown as "In progress" during class time and "Not yet marked" after it, both worked out from the clock |
| Completed | The tutor marks it, after it has started | Never set automatically |
| Cancelled | Student, tutor or administrator, with a reason | Record kept; the time becomes free |

Rescheduling keeps the status, updates the times and records the old and new times in the history. There are no separate "Confirmed" or "Rescheduled" statuses, because nothing needs confirming and a moved class is still scheduled.

| Who | Reschedule | Cancel |
|---|---|---|
| Student | Before the start, at least the tutor's notice period ahead | Before the start |
| Tutor | Before the start | While still scheduled |
| Administrator | Before the start, with a reason | While still scheduled |

## Endpoints

All under `/api/v1`.

| Method and path | Student `students/me/classes` | Tutor `tutors/me/classes` | Admin `admin/classes` |
|---|---|---|---|
| GET (list: tab, status, course, date range, page) | yes | yes | yes, plus tutor, student, text search |
| GET `summary` | yes | yes | yes |
| GET `options` | yes | yes | |
| GET `filters` | | | yes |
| GET `slots` | yes | yes | |
| POST | book | create | |
| GET `:id`, GET `:id/slots` | yes | yes | yes |
| POST `:id/reschedule`, `:id/cancel` | yes | yes | yes |
| POST `:id/complete`, PUT `:id/meeting-link` | | yes | |

## Screens

| Route | Contents |
|---|---|
| `/student/classes`, `/tutor/classes`, `/admin/classes` | Figures, list and calendar views, tabs, filters, pagination |
| `/student/classes/book`, `/tutor/classes/create` | Course, person, free time, length, title, description (tutor: meeting link) |
| `/{student,tutor,admin}/classes/[id]` | Details, join, reschedule, cancel, history (tutor: meeting link, mark completed) |
| Dashboards | Class figures and today's and next class. Zero appears only when the query returns it; loading shows "…" and failure shows "—" |

`/student/live-classes` and `/admin/live-classes` redirect to the new pages. The "not connected" placeholders were removed, and texts elsewhere that said the platform had no classes were corrected.

## Files

- New API: `services/api/src/modules/classes/` (module, controllers, service, DTOs, slot rules, tests).
- Changed API: `app.module.ts`, `prisma/schema.prisma` (maps the three tables), `notifications/notification-sync.service.ts` (reminders).
- New web: `src/components/classes/`, `src/lib/classes.ts`, the class routes under `src/app/`.
- Changed web: navigation, dashboards, tutor performance and student detail texts, availability calendar note, notification links.
- Removed: `components/tutor/schedule/classes.tsx` and the unused `TutorClassSchedule` component.

## Limitations

1. Administrators cannot create classes (not in the brief's administrator features).
2. A block or leave that covers part of an availability window removes the whole window. This is how the existing availability calculation behaves; it was left unchanged.
3. No recurring classes, group classes, attendance or recordings.
4. Parents do not see classes.
5. In-app notifications appear on the next visit. A reminder is created only if the person visits within the 24 hours before the class. No email, SMS or WhatsApp.
6. Institution-scoped administrators have no class screens; only super and platform administrators do.
7. The mockup's analytics chart and recent-activity panel were not built.
8. Class length is taken from the tutor's enabled durations, or 30, 45, 60 and 90 minutes if none are saved. Start times are offered every 30 minutes.
