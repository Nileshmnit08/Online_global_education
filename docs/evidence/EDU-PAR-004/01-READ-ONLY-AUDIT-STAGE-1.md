# EDU-PAR-004: read-only audit, stage 1 (STOPPED: student account missing)

Date: 2026-12-21 · Baseline `6d4f0cf` · Waiver: EDU-PAR-004 only. Interim governing documents: `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.

## Method

- **Runner:** queries ran from a local Node script using the API's Prisma client and the `DATABASE_URL` in `services/api/.env` (the live Supabase pooler, `aws-0-ap-northeast-1`). The connection string was never printed.
- **Read-only enforcement:** every query ran inside one transaction opened with `SET TRANSACTION READ ONLY`. The first query confirmed `transaction_read_only = on`, so PostgreSQL itself would have rejected any write.
- **Data selected:** no password hashes, tokens or secrets.
- **Writes:** none.

## Findings

### 1. Accounts and roles

| Account | Exists | Status | Roles | Profiles |
|---|---|---|---|---|
| `visit1991@gmail.com` | **yes**, 1 row (no duplicate) | ACTIVE; email not verified; created 2026-12-21 | `PARENT` (ACTIVE, PLATFORM, no expiry) | parent profile, user profile |
| `testnilesh@gmail.com` | **NO**: no row in `users` by `email` or `normalized_email` | — | — | — |

A narrow check for variant spellings of the student address found one account:
- **`testnilesh123@gmail.com`**: ACTIVE, role `STUDENT` (ACTIVE), created 2026-12-15.

**Per the approved boundary, work stops here** until the owner confirms which student account is intended. No account was created and no role was changed.

### 2. Parent–child relationship

The parent has:
- **no** guardian relationship (`student_guardian_relationships`);
- **no** guardian invitation;
- **no** notifications.

So today the parent dashboard correctly shows "No child linked yet".

### 3. Live migration state

The live database has **no tracking table** for `infra/database/migrations` (only Supabase's own `auth.schema_migrations`, `realtime.schema_migrations` and `storage.migrations`). State was therefore checked object by object:

| Migration | Objects checked | On live |
|---|---|---|
| 0031 | `certificates` | yes |
| 0032 | `announcement_audiences` | yes |
| 0033 | `live_class_events` | yes |
| **0037** | `live_classes.booking_type`, `delivery_format`, `max_capacity`, `tutor_service_id`, `venue_*`; `tutor_services.venue_*`; widened `live_class_events_event_type_check` (8 values) | **yes, all present** |
| **0038** | `attendance_records`, `attendance_correction_audits`, enum `AttendanceStatus` | **yes, all present** |

**0037 and 0038 are already applied on live.** This sprint therefore needs **no migration**. This corrects the earlier record that they were missing.

### 4. Attendance tables

- `attendance_records` exists.
- Statuses are `PRESENT`, `ABSENT`, `LATE` and `EXCUSED`. There is no `LEAVE` value, so "Leave" maps to `EXCUSED` (the existing status, as approved).
- Each record belongs to one `live_classes` session (`live_class_id`, unique per class and student) and needs `recorded_by` (a user).

### 5. The 0037 validity issue (rollback)

- `0033` created `live_class_events_event_type_check` allowing `CREATED`, `RESCHEDULED`, `CANCELLED`, `COMPLETED` and `MEETING_LINK_UPDATED`.
- `0037` replaced it with the same list plus `UPDATED`, `STUDENT_JOINED_GROUP` and `STUDENT_LEFT_GROUP`. That widened version is live now.
- The rollback tested in EDU-TUTOR-E2E-004 removed the columns but **did not restore the 0033 check**. It also is not in the repository.

A corrected rollback would:
1. reinstate the 5-value check;
2. first verify that no live row uses the 3 newer values, or it would fail.

**Since 0037 is already live and in use, rolling it back is not recommended.** The corrected script will be prepared for the record only, not for execution.

## Not yet audited (blocked until the student account is confirmed)

The student's existing academic and learning data, the notification and announcement infrastructure on live, the calendar completeness for October and November 2026, implementation gaps, the production SQL scripts and the execution sequence.
