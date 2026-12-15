# EDU-WEB-025 — Class History Audit

Audit of the repository on 2026-12-14. The live database was not accessed.

## Root cause

The message "No class history is available" comes from a static placeholder in the **deployed** code (`origin/main`, `apps/web/src/components/tutor/schedule/classes.tsx`). It calls no API, so no record could ever appear.

The class system that replaces it was built in local commit `bd90b63`, which has not been pushed. Its database migration, `0033_class_sessions.sql`, has not been applied to the live database.

## Existing architecture

| Area | Finding |
|---|---|
| Model | `live_classes`, `live_class_participants` (from migration 0001) plus `live_class_events` (0033, history). No second model is needed. |
| Availability | Tutor rules, exceptions, leave and preferences; booking uses the same slot calculation |
| Enrolment and courses | Booking checks active enrolment and the tutor's course assignment on the server |
| APIs | `students/me/classes`, `tutors/me/classes`, `admin/classes` |
| Screens | Student, tutor and admin class list, calendar, booking and detail pages |
| Access | Role guard per controller; every query is limited to the caller's own rows except for administrators |
| Time zones | Instants stored; shown in the viewer's zone; date filters use that zone |

## Gaps found against this brief

| # | Gap |
|---|---|
| G1 | A class later today was missing from Upcoming. One that ended today and was not marked appeared only under Today. |
| G2 | Students and tutors had no All History tab. |
| G3 | Students could not search or filter by tutor, and the course filter listed only current courses. |
| G4 | Loading, empty, error and unavailable messages differed from the brief. |
| G5 | Class cards did not show duration. |
| G6 | No Add to Calendar action (shown in the mockup). |

## Not supported by the data

- **Actual start and end times:** nothing in the platform reports when a class really started or ended, so none are recorded.
- **NO_SHOW:** there is no attendance signal. Adding the status would change the unapplied migration and needs a rule for who may set it.
- **In progress:** worked out from the clock, not stored.
- **Class topics, course images, subject and grade on the card:** not part of a class record.
