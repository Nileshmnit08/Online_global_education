# EDU-WEB-011 — Tutor Live Class Scheduling, Calendar & Session Management

**Status: NOT COMPLETE.** The platform has no class or live-session API, so everything that needs a class record
(dashboard figures, calendar sessions, upcoming/history lists, class details, create, reschedule, cancel,
session conflicts, live-class entry) cannot be built honestly. What the backend does support — tutor availability,
blocked time, leave and scheduling preferences — is built, tested against the real API, and shown on a calendar.

Nothing was committed. No migration, `prisma db push`, reset or backend change. No live Supabase data was touched;
all real-API tests ran against a throwaway PostgreSQL.

## 1. What was built

| Route | Component | State |
|---|---|---|
| `/tutor/classes` | `TutorScheduleDashboard` | Five cards (Today's, Upcoming, Completed, Cancelled, Teaching hours) show "—" with the reason, never 0. Links to availability and calendar. |
| `/tutor/classes/calendar` | `TutorCalendar`, `CalendarToolbar`, `CalendarSessionCard` | Month / week / day, previous / next / today, display time-zone selector. Layers: open slots, extra availability, blocked time, approved and pending leave. Says plainly that classes are not on it; no course/status filters (nothing to filter). |
| `/tutor/classes/upcoming` | `UpcomingClasses` | Honest unavailable page, no API call. |
| `/tutor/classes/history` | `CompletedClasses` | Honest unavailable page, no API call. |
| `/tutor/classes/[classId]`, `/manage` | `ClassDetails` | Unavailable; the id is never sent anywhere; no reschedule/cancel/join controls. |
| `/tutor/availability` | `TutorAvailability`, `ScheduleConflictAlert` | Full management (below). |

Not built because no backend exists: `ClassSessionForm`, `RescheduleDialog`, `CancelSessionDialog`.

### Availability page (real API)
* Weekly schedules: list (inactive ones kept and marked), create, edit (name, end date, zone, windows), deactivate with confirmation (the API soft-deactivates; history kept).
* Windows editor: day, from, to; invalid range, same-day overlap and the daily teaching limit are refused before any call.
* **Cross-schedule overlap is blocked in the page** (`ScheduleConflictAlert`) because the API accepts it (gap A1).
* Blocked time / holiday / personal leave / extra availability: local date and time in a chosen zone are converted to exact UTC instants (DST-safe) and sent with the zone; skipped clock times (spring forward) are refused with an explanation, repeated ones (fall back) are flagged; overlap with an existing period or approved leave is an advisory warning.
* Leave: request, list, cancel a pending request. Approval is an admin function; tutors cannot approve their own.
* Preferences and session lengths: validated against the API's ranges; only changed values are sent. Until saved, the values are labelled as platform defaults, and the zone offered is the device's, not UTC.
* Success messages appear only after the API answers; API errors are shown and the form is kept.
* Writes are offered only when `verificationStatus === 'APPROVED'` (the API enforces the same); otherwise the page explains why.

## 2. API mapping

| Need | Endpoint | Used |
|---|---|---|
| Overview | `GET /tutors/me/availability` | yes |
| Open slots (range, viewer zone) | `GET /tutors/me/availability/slots` | yes (calendar pads ±1 day so display-zone edges are covered) |
| Rule create / update / deactivate | `POST/PUT/DELETE /tutors/me/availability/rules[/:id]` | yes |
| Exceptions | `POST/PUT/DELETE /tutors/me/availability/exceptions[/:id]` | yes |
| Leave | `POST /tutors/me/leave-requests`, `POST …/:id/cancel` | yes (note: **not** under `/availability`; the first draft used the wrong path and the real-API test caught it) |
| Preferences | `PUT /tutors/me/scheduling-preferences` | yes |
| `GET /availability/calendar` | exists | not used (its WEEK/MONTH window is off by one; `/slots` with an exact range is used instead) |
| Classes, sessions, schedule, join, reschedule, cancel | **none** | probed: `/live-classes`, `/tutors/me/classes`, `/tutors/me/sessions`, `/classes`, `/sessions`, `/live-classes/schedules`, `/tutors/me/schedule`, `/live-classes/:id/join` all 404 |

## 3. Backend gap report

**Blocking (class features)**
* C1. No class/session API at all. The database has `live_class_schedules`, `live_classes` (FK to `tutors`, `provider_code NOT NULL`), `live_class_participants`, `live_class_attendance`, `live_class_recordings`, `live_class_resources`, but Prisma has no model and no endpoint uses them. `AcademicClass` is a student cohort, not a session.
* C2. No meeting/provider integration, so there is no real meeting link; none is invented.
* C3. No student schedule data and no class notification endpoints, so tutor/student conflicts and reschedule/cancel notices cannot exist.
* C4. Availability is not checked against sessions (none exist), so "availability must not override confirmed sessions" cannot be enforced yet.

**Availability defects (all verified on the throwaway API)**
* A1. A new rule overlapping another active rule is accepted (201). Guarded in the browser only; the backend must enforce it.
* A2. A rule with an empty `windows` list is accepted. The page requires one window.
* A3. An exception overlapping another exception is accepted. The page warns only.
* A4. A datetime without `Z` is accepted and read as UTC even when `timezone` says otherwise. The page always sends UTC instants.
* A5. `GET /availability/calendar`: WEEK returns 8 days, MONTH 31.
* A6. Approved leave blocks by UTC date, not the tutor's zone.
* A7. Availability writes need an APPROVED profile, so draft tutors cannot prepare a schedule.
* A8. `/tutors/me/*` has no role guard (G2): a student gets 404 "Tutor profile not found" rather than 403.
* A9. Exception delete is a hard delete; PUT cannot change an exception's time zone.
* A10. `effectiveUntil` cannot be cleared once set (the page does not offer clearing).

Cross-tutor access was probed against the API: updating, deleting or viewing another tutor's rule returns 403.

## 4. Time zones
Weekly windows are wall-clock times in the rule's own IANA zone, as the backend stores them; the page never rewrites them. Exceptions travel as UTC instants. Everything is displayed in the tutor's saved scheduling zone (device zone until one is saved), selectable on the calendar. Conversion is DST-safe and unit-tested (New York across the March change, skipped and repeated local times, IST, instants preserved across views).

## 5. Tests (actual results)
* `tsc --noEmit`: exit 0.
* Vitest: 210 passed (23 new in `tests/schedule.test.ts`: conversion, DST, ranges, validation, cross-zone overlap, exceptions, leave, preferences).
* Production build: compiled; 7 new routes.
* Mocked Playwright, whole suite: 319 passed, 60 skipped, 0 failed (32 new in `e2e/tutor-schedule.spec.ts`: honest class pages with no class-API calls, gating of unapproved tutors, create/edit/deactivate, invalid ranges, within- and cross-schedule overlap, API rejection, success only after the API confirms, exceptions as UTC, DST gap, leave, preferences, calendar views/navigation/time-zone change, 390 px fit of every page).
* Real API on a throwaway PostgreSQL (`e2e/tutor-schedule-seeded.spec.ts`, 6/6): create a schedule and see it after reload, duplicate refused, blocked time/leave/preferences persisted, calendar in Asia/Kolkata and America/New_York, another tutor sees none of it, a student is redirected away.
* Not testable: class creation, reschedule, cancel, tutor/student session conflicts, live-class entry authorisation (no API).
* Real-API regression of earlier suites (fresh throwaway database; an interrupted first pass was rerun after the API process had been killed): account 9, analytics 2, tutor 9 (its class-schedule test updated for the new page), student 7, real-api 7, tutor-courses 7, exam 4 — all passed.
* `.next/static` secret scan: 91 files, 0 hits.
* Real-API testing found one bug the mocks hid (leave and preferences are served under `/tutors/me/…`, not `/availability/…`) and one UX bug (first preference save would have stored UTC); both fixed.

## 6. Screenshots
`docs/frontend/screenshots/edu-web-011-*-{desktop,mobile}.png`: classes, upcoming, history, class-details, availability (empty, populated, full), calendar (month, week, day), other-tutor.

## 7. Acceptance
Not met: class dashboard figures, calendar sessions, session lists, details, create, reschedule, cancel, session conflict detection, live entry. All wait on C1–C4. Met for what the backend supports: availability, blocked time, leave, preferences, time-zone handling and the calendar of real availability.

## 8. Decision needed
A backend sprint is needed to model and expose live classes (C1–C4) and to enforce A1–A4 server-side before EDU-WEB-011 can be completed. EDU-WEB-012 was not started.
