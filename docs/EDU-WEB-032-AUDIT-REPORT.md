# EDU-WEB-032 — Phase 1 Audit: Live Class Notifications and Reminders

Date: 2026-12-15, updated for the revised brief. No application code, migration or database was changed for this sprint.

**Update:** local implementation was approved after this audit, with "class started" excluded completely. It was built on the local, unreleased class fixes. The text below records the state at audit time; see the implementation and test reports for what was done.

## 1. Result

**Ready to implement, except "class started", once the class fixes are released and you approve.**

The class-session functions and the join security control exist and are tested. They are not yet on the live site. There is no "class started" event, so that one notification cannot be built from a real event.

## 2. Dependency status

| Dependency | State | Effect on 032 |
|---|---|---|
| EDU-WEB-025 scheduling and history | Pushed and deployed (`bd90b63`) | Source of the class events |
| Class history fixes | Tested; committed locally (`d19508f`) on `release/class-history-join-fix`. Not pushed | Base for 032 |
| EDU-SEC-031 join fix | Implemented and tested; being released on the same branch. Not pushed or deployed | Supplies the eligibility rule for recipients |
| EDU-WEB-030 Coming Soon screens | Uncommitted | Not required by 032 |
| EDU-WEB-031 virtual classroom | Phase 1 audit only; no video provider | **Blocks "class started"** |
| Migration `0033` on live | Not confirmed applied | Without it, live class screens return 503 and no class events occur |
| Scheduled job | None | **Needed for every timed reminder**; part of this sprint |
| Email and push providers | Mock adapters only | No email or push delivery |

## 3. Existing infrastructure to reuse

| Part | What exists |
|---|---|
| Tables | `notifications` (unique `idempotency_key`), `notification_delivery_attempts` (status and attempt number), `notification_preferences`, `user_device_tokens` |
| Unused tables | `notification_templates`, `notification_delivery_logs` |
| Service | `dispatchNotification()` with deduplication and preferences; push retries up to three times |
| Lazy events | `NotificationSyncService`, run when a person opens the inbox |
| API | `/api/v1/students/me/notifications` and preferences, used by students and tutors, each for their own records |
| Class notices | Booked, scheduled, rescheduled, cancelled, meeting link changed; sent after the class transaction |
| Event history | `live_class_events`, written in the same transaction as each class change |

## 4. Requirement check

| Requirement | Today |
|---|---|
| Unread count, mark read, mark all, history, loading and empty states | Present |
| Error state | Present (shared query component); to be verified in tests |
| Open the related page | Present, including class pages |
| Categories | All, Messages, Announcements, Course Updates, System Alerts. Not the five requested |
| Scheduled, rescheduled, cancelled | Present |
| Class completed | Missing |
| Class started | Missing; blocked by 031 |
| 24-hour reminder | Only if the person opens the app that day |
| 1-hour and 15-minute reminders | Missing |
| Recipient's time zone, default Asia/Kolkata | Missing |
| Preferences | In-app on or off per category. Reminders and schedule changes cannot be chosen separately |
| Retry of failed delivery | Push only, immediately; nothing later |
| Admin monitoring and templates | Missing |

## 5. Defects and security issues

| # | Finding | Severity |
|---|---|---|
| N1 | A tutor enquiry path asks for email; the mock answers "success", so it is recorded as **`SENT` though no email left**. Mock push would do the same | High |
| N2 | Reminders are created only when the recipient opens the inbox | High |
| N3 | Reminders skip the eligibility check, so a dropped student is still reminded | Medium |
| N4 | A failed class notification is only logged: no record, no retry | Medium |
| N5 | Reminder text is in UTC; other class notices use the class's zone, not the reader's | Medium |
| N6 | No migration enables row level security on the notification tables. Live state not checked | Medium |
| N7 | Another person's notification answers 403, confirming it exists; 404 would not | Low |
| N8 | `user_preferences.timezone` defaults to `UTC`, so "not set" looks like a choice of UTC | Low |

N1 to N8 come from reading the code and migrations and have not been reproduced. Ownership is enforced: the code refuses reading or changing another person's notification.

## 6. Schema, scheduler and costs

### Scheduler

| Option | Finest interval | Cost and change |
|---|---|---|
| Vercel Cron, Hobby | Once a day | Free, but cannot do 1-hour or 15-minute reminders |
| Vercel Cron, Pro | Once a minute | Paid plan; a failed run is not retried |
| **Supabase Cron with `pg_net`** (recommended) | Every minute | No plan limit stated; needs two extensions and a secret on the live database |

No email or push provider is proposed, so there is no new provider cost.

### Schema (proposal only)

| Change | Purpose |
|---|---|
| Enable row level security, no policy, on the notification tables | N6 |
| Enable `pg_cron` and `pg_net`, store the secret, create one job | Reminders (Supabase option only) |

No new table or column is expected.

## 7. Proposed design

- A protected endpoint run every few minutes; it rejects calls without the secret.
- Reminders are computed from the class's current time and status, so cancelled classes get none and rescheduled classes use the new time. Already-shown reminders for the old time are withdrawn.
- Key: class, start time, offset and person, so repeated or late runs cannot duplicate.
- A late run sends only the nearest reminder still useful, never one for a class already started.
- Recipients pass the join eligibility rule.
- The same run creates missing class notices from `live_class_events` and records the failure and retry, which covers N4.
- Time zone: the person's profile time zone, otherwise `Asia/Kolkata`.
- Email and push show as unavailable and are not attempted until a real provider confirms delivery (N1).
- Intervals are fixed at 24 hours, 1 hour and 15 minutes, set on the server, with an on/off preference.
- Template management is left until a message actually reads a template.

## 8. Decisions needed

1. Approve implementation without "class started"?
2. Is the Vercel project on Hobby or Pro?
3. Keep "Messages" as a sixth category? The requested five have no place for tutor messages (recommended).
4. Fixed intervals with an on/off switch (recommended), or intervals each person chooses?

## Sources

- https://vercel.com/docs/cron-jobs/usage-and-pricing
- https://vercel.com/docs/cron-jobs/manage-cron-jobs
- https://supabase.com/docs/guides/cron
- https://supabase.com/docs/guides/functions/schedule-functions
