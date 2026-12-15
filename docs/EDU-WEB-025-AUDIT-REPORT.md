# EDU-WEB-025 Class Scheduling, Booking & Live Sessions: Audit Report

Audited from the code before implementation. The live database was not accessed.

## What exists

| Area | Found |
|---|---|
| Availability (migration 0019) | Weekly rules and windows (optional course and subject scope), one-off exceptions, leave, scheduling preferences (notice, booking window, buffer, daily limits, consecutive limit, time zone), session durations. Slot calculation in `TutorAvailabilityService.calculateSlotsForTutor` |
| Class tables (migration 0001) | `live_classes`, `live_class_participants`, `live_class_attendance`, `live_class_schedules`, `live_class_recordings`, `live_class_resources`. **No code reads or writes them** and Prisma does not map them |
| Booking | None. Consultation requests (0022) are explicitly not bookings |
| Eligibility | `tutorCourseIds` (which courses a tutor teaches); `student_course_enrolments` |
| Notifications | EDU-WEB-023 inbox; `LIVE_CLASS` category exists |
| Video | No provider and no meeting creation anywhere |
| Web | Tutor class pages that state scheduling is not connected; "Live Classes" placeholders for student and admin; tutor availability screens |
| Time | Stored as `timestamptz`; availability is wall-clock time in the rule's IANA time zone |

## Why the class tables cannot be used as they are

1. `live_classes.tutor_id` references the legacy `tutors` table. The application uses `tutor_profiles` and never writes `tutors`, so no class could be saved.
2. No columns for description, time zone, meeting link, cancellation reason or creator, and no history.
3. `status` accepts any text.
4. `live_classes` has a row policy that lets any database role read and write rows with no institution, and the participants table has no row protection. Meeting links must not be stored like that.

## Proposed database change: `0033_class_sessions.sql`

Reuses the existing tables; creates no second session or booking model.

- Point `live_classes.tutor_id` at `tutor_profiles`. Aborts if any existing row would not match.
- Add `description`, `timezone`, `meeting_url`, `cancellation_reason`, `created_by`; check status, time order and `https` links.
- Add `live_class_events` for history.
- Row level security with no policy on `live_classes`, `live_class_participants` and `live_class_events`, so only the API can reach them.

To be applied by hand only after approval. Until then the class screens report that scheduling is unavailable.

## Decisions

- **Meeting links** (approved by the product owner on request): the tutor enters an `https` link from their own meeting tool. No provider is added.
- **Availability is the source.** A class can only be booked inside a calculated availability window, for tutors and students alike. Availability alone creates nothing.
- **A booking is a class.** One `live_classes` row with a tutor and a student participant. No approval step.
- **Lifecycle:** Scheduled, Completed, Cancelled. Rescheduling updates the row and records history. "In progress" is shown from the clock. Only the tutor marks a class completed.
- **Admins** view, reschedule and cancel. They do not create classes (not in the brief's admin features).

## Outside this sprint

Recurring classes, attendance, recordings, payments, group classes, parent view of classes.
