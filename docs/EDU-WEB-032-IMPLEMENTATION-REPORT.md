# EDU-WEB-032 — Implementation: Live Class Notifications and Reminders

Date: 2026-12-15. Local changes only. **No production database, migration, provider, commit, push or deployment.** "Class started" is excluded from triggers, screens and tests (one test asserts it is never created).

## 1. What was built

| Area | Behaviour |
|---|---|
| Notification center | Tabs: All, Classes, Assignments, Courses, System Updates, Messages. Course announcements appear under Courses, other announcements under System Updates |
| Class notices | Scheduled or booked, rescheduled, cancelled, completed (new) and meeting details changed, to student and tutor |
| Reminders | 24 hours, 1 hour and 15 minutes ("Class starting soon") before, to student and tutor |
| Time zone | The reader's profile time zone, otherwise `Asia/Kolkata` |
| Preferences | "Class reminders" is separate from "Class schedule changes" |
| Admin monitoring | On Admin → Communication: counts by channel and result, failed attempts with retry state, unsent class changes, class event history, "Send due and unsent now" |
| Recovery | A class notice that could not be saved is made again from the class history on the next run (last 24 hours) |
| Email retry | Up to three attempts, only when a real provider is configured |

Existing tables, inbox API and preference screens are reused. No new table or column.

## 2. Event flow

```
Class change (create, reschedule, cancel, complete, link)
  └─ one transaction: live_classes + live_class_events
       └─ after commit: publishClassEvent(event)  ── one notice per person, fixed key
             └─ on failure: logged; the class change stands

Scheduled job (or a person opening their inbox, for their own reminders)
  ├─ reminders: scheduled classes starting within 24 hours → nearest due reminder
  ├─ recovery: latest change per class in the last 24 hours with no notice → publish again
  └─ retry: failed email, when a provider is configured
```

## 3. Reminder rules

- Worked out from the class as it stands, so nothing is queued. Cancelled classes get none; moved classes use the new time and their earlier reminders are withdrawn.
- Only the nearest due reminder is made, so a delayed job never sends a stale one.
- None for a moment already past when the class was booked or moved. A class booked five hours ahead gets the 1-hour and 15-minute reminders only.
- None for a class that cannot be joined (enrolment, approval, assignment or account ended).
- Keys are tied to the booking or move, the interval and the person, so repeated or overlapping runs add nothing.
- Intervals are fixed on the server; people switch reminders on or off.

## 4. Changes in existing behaviour

- Another person's notification now answers **404**, not 403.
- The running app no longer records mock email or push as `SENT`; with no provider, nothing is attempted.
- Class notices and reminders show the reader's time zone instead of UTC or the class's zone.
- A person who had switched "Classes" off stays without reminders until they choose a reminder setting.

## 5. Endpoints

| Endpoint | Access |
|---|---|
| `POST` or `GET /api/v1/internal/notification-job` | `Authorization: Bearer <NOTIFICATION_JOB_SECRET>`; refused while the secret is missing or under 32 characters; returns counts |
| `GET /api/v1/admin/notifications/stats`, `failures`, `events` | Super and platform administrators |
| `POST /api/v1/admin/notifications/retry` | Super and platform administrators |

## 6. Not yet switched on: the scheduler

Nothing calls the job until you set one up. Until then a reminder appears only when the person opens the app. Neither option below has been run.

**Supabase Cron** (changes the live database). Set `NOTIFICATION_JOB_SECRET` on the API, then in the SQL editor:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('<same value as NOTIFICATION_JOB_SECRET>', 'notification_job_secret');
select cron.schedule('class-notifications', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<your site>/api/v1/internal/notification-job',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'notification_job_secret')));
$$);
```

Supabase's documentation warns that `pg_net` keeps the decrypted value in its request queue table, so limit who can read it.

**Vercel Cron** (Pro plan; Hobby runs once a day). A cron entry for the same path calls it with `GET`. Vercel sends its `CRON_SECRET` as the bearer token, so set both variables to the same value; I did not re-check that convention.

## 7. Database proposal

[`0034_notification_security.sql`](../infra/database/migrations/0034_notification_security.sql) enables row level security, with no policy, on the notification tables. **Not applied** to any hosted database. The feature works without it.

## 8. Files

**New (API):** `classes/eligibility.ts`, `classes/class-notices.ts`, `notifications/class-reminders.ts`, `notifications/recipient-time.ts`, `notifications/notification-monitor.service.ts`, `notifications/notification-monitor.controller.ts`, `notifications/adapters/unconfigured-providers.ts`, `notifications/tests/class-notifications.db.spec.ts`

**Changed (API):** `classes/classes.service.ts`, `notifications/notifications.service.ts`, `notifications/notifications.module.ts`, `notifications/notification-sync.service.ts`, `notifications/interfaces/notifications.interfaces.ts`, and three tests (`notifications.integration.spec.ts`, `notifications.service.spec.ts`, `classes.db.spec.ts`)

**New (web and database):** `components/communications/monitoring.tsx`, `infra/database/migrations/0034_notification_security.sql`

**Changed (web):** `lib/communications.ts`, `lib/account.ts`, `lib/tutorAccount.ts`, `components/account/settings.tsx`, `components/communications/admin.tsx`, `tests/communications.test.ts`, `e2e/communications-seeded.spec.ts`

Several of these files also hold earlier uncommitted work, so a commit of this sprint alone would need separating by hunk. It depends on the class history and join fixes.

## 9. Remaining limitations

- No scheduler, email or push provider is connected.
- The delivery table counts only messages that record a delivery attempt; most inbox messages record none.
- On a phone, the Email column of the preference table is cut off.
- No template management: no message reads a template yet.
- "Meeting details changed" notices are not recovered if they fail.
- Unsent detection covers class changes only, not other notification types.
- Reschedule and cancellation notices reach both people even if the relationship has ended, so they learn the class changed.
- The job reads every class starting within 24 hours on each run; fine now, to be batched if volume grows.
- **Found, not fixed (older code):** the public course catalogue returns 500 if a listed course has a lesson with no `created_by`. The column allows that; the data model does not.
