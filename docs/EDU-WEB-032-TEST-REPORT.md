# EDU-WEB-032 — Test Report: Live Class Notifications and Reminders

Date: 2026-12-15. Throwaway local PostgreSQL and a stand-in email provider. No production access.

## 1. Results

| Check | Result |
|---|---|
| New notification database tests (`class-notifications.db.spec.ts`) | 16 passed |
| All API unit and database tests | 88 suites, 349 passed |
| Web unit tests | 336 passed |
| Type checks and builds, API and web | Passed |
| Browser, mocked API (whole set) | 521 passed, 166 skipped, 3 failed; the 3 passed on rerun |
| Browser, real local API: communications | 9 passed |
| Browser, real local API: account, tutor account, classes | 9, 9 and 6 passed |

## 2. What the database tests cover

Booking, rescheduling, cancellation, completion and link changes; reminders at 24 hours, 1 hour and 15 minutes without duplicates; delayed runs; moved and cancelled classes; eligibility; time zones; preferences; recovery and email retry; the protected job endpoint; administrator-only monitoring without message text. One test asserts that no "class started" notification is created.

## 3. Expectations changed by this sprint

- Another person's notification returns 404, not 403.
- "Assignments" is labelled "Assignment updates"; tutors have seven switches.
- Notification tabs are renamed.

## 4. Seen in screenshots

`docs/frontend/screenshots/edu-web-032-*`

- On a phone, the Email column of the preference table is cut off at the right edge.
- The administrator delivery table counts messages that record a delivery attempt (2 in the screenshot), far fewer than all notifications (27): most inbox messages record none.

## 5. Not tested

- A real scheduler calling the job.
- Real email or push delivery (no provider).
- Migration 0034 on a hosted database.
- The live site.
