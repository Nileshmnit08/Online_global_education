# Migration 0037: impact assessment (missing on production)

**Date:** 21 December 2026. **Scope:** `infra/database/migrations/0037_group_and_offline_class_bookings.sql` (EDU-TUTOR-E2E-002).
**Owner decision in force:** do not reapply 0037 to production yet (option 2). This document is the assessment you asked for before 0037 is considered resolved. It changes nothing.

## 1. Conclusion

- **0037 being missing breaks most of the existing class features on production, for every user.** I tested this on a local copy of production's exact schema (§4):
  - Without 0037, 14 of 20 class-related API endpoints fail with HTTP 500.
  - With 0037 applied to that same copy, all 20 return 200.
  - Every logged failure names a 0037 column, and nothing else.
- The code has needed 0037 since commit `b117ecb` (18 December 2026), which is on `origin/main` and deployed.
- **I recommend reapplying 0037** once the owner knows who removed it and why (§6). It only adds things, can safely be run more than once, and production holds no class data it could conflict with.

## 2. What 0037 changes

| Object | Change |
|---|---|
| `live_classes` | adds `booking_type` varchar(24) NOT NULL DEFAULT 'PRIVATE', `delivery_format` varchar(24) NOT NULL DEFAULT 'ONLINE', `max_capacity` int NOT NULL DEFAULT 1, `tutor_service_id` uuid NULL → `tutor_services(id)` ON DELETE SET NULL, `venue_name` varchar(200) NULL, `venue_address` text NULL, `venue_instructions` text NULL |
| `live_classes` constraints | `live_classes_booking_type_check` (PRIVATE, GROUP), `live_classes_delivery_format_check` (ONLINE, OFFLINE), `live_classes_max_capacity_check` (1–500), plus the foreign key `live_classes_tutor_service_id_fkey` |
| `live_class_events` | replaces `live_class_events_event_type_check`, adding `UPDATED`, `STUDENT_JOINED_GROUP` and `STUDENT_LEFT_GROUP` to the 0033 values |
| `tutor_services` | adds `venue_name` varchar(200), `venue_address` text, `venue_instructions` text (all NULL) |
| index | `idx_live_classes_group_discovery` on (booking_type, delivery_format, status, scheduled_start_at) |

The script runs in one transaction with `ADD COLUMN IF NOT EXISTS` and `DROP CONSTRAINT IF EXISTS`, under a 5-second lock timeout.

## 3. Production schema compared with the migrations

I dumped the whole public schema (columns, constraints, indexes, triggers) read-only from production. I compared it with a database built from every migration in the repository (`impact-0037/schema-diff-production-vs-migrations.txt`). There are exactly two kinds of difference:

1. **All of 0037 is missing:** 10 columns, 3 checks, 1 foreign key and 1 index. The event-type check is back to the exact 0033 list.
2. **One unrelated, pre-existing drift:** `assignments.course_id` allows NULL on production but is NOT NULL in migration 0026. Production is the less strict side, and nothing in this work depends on it.

After applying the corrected rollback, and copying that one drift, the local copy matched production line for line: 4,107 lines, 0 differences. Every local test below used that copy.

## 4. Which features depend on 0037

Prisma reads every column of a model unless the query names specific fields. The `LiveClass` and `TutorService` models list the 0037 columns, so any query that loads whole rows fails when those columns are missing, even on an empty table. I tested this three ways.

**(a) The API's own query shapes on production**, each in a read-only transaction (`impact-0037/orm-probe-live.txt`):
- Full-row class reads and full-row tutor-service reads fail with "column `live_classes.booking_type` / `tutor_services.venue_name` does not exist".
- When I ran this, production held 0 classes and 0 tutor services. So queries that join through classes could not reach the missing columns there; probe (b) settles those.

**(b) The same probe on the production-shaped local copy holding 46 classes** (`impact-0037/orm-probe-local-prodshape.txt`):
- 6 of the 12 query shapes fail, including class lists, class notices and the tutor attendance list.

**(c) Every class-related endpoint, called as each role**, on the production-shaped local stack (`impact-0037/class-impact-local.txt`), then again after applying 0037 to the same database (`class-impact-local-with0037.txt`):

| Endpoint | Without 0037 | With 0037 |
|---|---|---|
| Student: classes list, summary, class detail, group sessions | **500** | 200 |
| Student: my attendance | **500** | 200 |
| Student: class filters, notifications inbox | 200 | 200 |
| Tutor: classes list, summary, class detail | **500** | 200 |
| Tutor: take attendance (class register) | **500** | 200 |
| Tutor: my services | **500** | 200 |
| Tutor: class filters | 200 | 200 |
| Parent: children's classes, classes summary, class detail | **500** | 200 |
| Parent: dashboard, notifications, EDU-PAR-004 monthly attendance and academic record | 200 | 200 |

- The local API log holds 22 errors: 20 name `live_classes.booking_type` and 2 name `tutor_services.venue_name`. No 500 had any other cause.
- **Writes**, from reading the code (not run, so nothing was changed):
  - Creating a class fails: `create` returns the full row.
  - Reschedule, cancel and complete fail: each loads the full row first.
  - Group join and leave fail: they also write event types the 0033 check rejects.
  - Editing a class records an `UPDATED` event, which the 0033 check rejects.
- **Not affected:**
  - Notifications: the inbox catches the reminder failure and logs it.
  - Admin dashboard class counts: `groupBy` names its columns.
  - The new EDU-PAR-004 endpoints: they select only columns that predate 0037.

**Browser check:** on the production-shaped stack, the EDU-PAR-004 live-data spec passed 16 of 18 tests. The 2 failures are 0037 effects, and both pass once 0037 is reapplied locally:
- 08: the parent dashboard's "Tutors" tile shows "Could not load", and the parent live-classes page fails.
- 21: the student's class endpoints return 500.

## 5. When it was removed, and by whom

- **When:** the read-only audit at 13:14:56 IST on 21 December 2026 shows 0037 present (`live/q8-out.txt`). The first insert attempt, at about 13:54, failed on `booking_type`. So it was removed in that 39-minute window.
- **By whom: unknown.**
  - Production keeps no history of the app's migrations; the only migration tables belong to Supabase's own `auth`, `storage` and `realtime` schemas.
  - The removal also put back the exact 0033 event check. The old rollback note (`docs/evidence/EDU-TUTOR-E2E-002/…ROLLBACK.sql`) does not touch that check, so that note was not run as written.
- **Not this assistant session.** The session transcript shows:
  - every production connection was read-only (`ro.js`, `live.js readonly` and `precheck`);
  - the only `live.js execute` runs used `par004-insert.sql`;
  - the rollback test script (`rbtest.js`) connects only to `127.0.0.1:55438` (local).
- **Data loss:** production had 0 classes and 0 tutor services at 13:54, so the dropped columns probably held no data. I can't verify this for the moment of removal.

## 6. Options

| Option | Effect | Risk |
|---|---|---|
| **A. Reapply 0037 (recommended)** | Class features work again (§4, with-0037 column). | Low: it only adds things and is idempotent. It was tested locally on the production-shaped copy with the 357 EDU-PAR-004 test rows present: applied cleanly, and the test classes took the defaults PRIVATE / ONLINE / 1. It takes brief locks; the 5-second lock timeout aborts rather than queueing. |
| B. Remove the code's dependence on 0037 | Revert or redesign EDU-TUTOR-E2E-002 (group and in-person classes). | High: a large code change, and the feature is lost. |
| C. Leave it as it is | Class lists, details, attendance and tutor services stay broken (500) for all users. | Ongoing outage. |

**Before choosing A**, find out who removed 0037 and why: check the Supabase dashboard's logs, and ask whoever else has production database access. If it was removed on purpose to fix a problem, reapplying it brings that problem back.

## 7. How this affects EDU-PAR-004

- The test-data insert (v2) uses no 0037 column. It works with or without 0037.
- The two class-page checks (spec tests 08 and 21) will fail on production until 0037 is resolved. That is expected and is not a defect in EDU-PAR-004.
