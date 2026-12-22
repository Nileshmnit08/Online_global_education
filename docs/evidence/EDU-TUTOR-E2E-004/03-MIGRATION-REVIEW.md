# Migration review — 0037 and 0038 (local review only; production approval withheld)

Neither migration has been applied to production. Both have been applied only to local throwaway PostgreSQL databases on 127.0.0.1. `seed-rbac-roles.sql` has not been applied to production either.

## 0037_group_and_offline_class_bookings.sql

| Property | Finding |
|---|---|
| Transaction | It runs in a single transaction with `lock_timeout` guarded |
| Re-runnable | Yes: `IF NOT EXISTS` guards and DO-blocks |
| Columns added to `live_classes` | `booking_type`, `delivery_format`, `max_capacity`, `tutor_service_id`, `venue_name`, `venue_address`, `venue_instructions`. All are nullable or have defaults, so existing rows remain valid. |
| Event-type CHECK | Replaces 0033's auto-named `live_class_events_event_type_check` with a **superset**. 0033 allowed CREATED, RESCHEDULED, CANCELLED, COMPLETED and MEETING_LINK_UPDATED. 0037 adds UPDATED, STUDENT_JOINED_GROUP and STUDENT_LEFT_GROUP. |
| ⚠ Finding | Existing code already writes `UPDATED` when a class is edited. On a database built from migrations **without** 0037, editing a class therefore fails the CHECK. This makes 0037 a prerequisite for a working class edit, not just for group classes. |
| ⚠ Rollback | The rollback (`docs/evidence/EDU-TUTOR-E2E-002/0037_...ROLLBACK.sql`) does not restore the original 0033 event-type constraint. It must be amended before any production use. |
| Constraint gap | No CHECK ties `booking_type = 'PRIVATE'` to `max_capacity = 1`. This is enforced only in the application. |
| Cost | Adding the CHECK constraints scans `live_classes`. Adding them as `NOT VALID` and validating separately would avoid a long lock on a large table. |

## 0038_attendance_records.sql

| Property | Finding |
|---|---|
| Re-runnable | Yes. Each foreign key is added in its own DO-block. |
| Table | `attendance_records`: unique `(live_class_id, student_id)`, plus indexes on `(student_id, recorded_at)`, `(institution_id, recorded_at)` and `(live_class_id, status)` |
| Foreign keys | Only to `live_classes`, with ON DELETE CASCADE; the correction audit table cascades from the record |
| ⚠ Missing foreign keys | `student_id`, `recorded_by` and `modified_by` have no foreign key to `users` |
| ⚠ RLS | There is no RLS policy. `live_classes` has a `tenant_isolation` policy from 0033; attendance should have a matching one before production. |

### 0038 compared with the earlier draft (`docs/evidence/EDU-ADMIN-ATTENDANCE-DB-001/README.md`, never applied)

| Aspect | Draft | 0038 |
|---|---|---|
| Columns, types, unique key, indexes | — | Same as the draft |
| Cascading foreign keys | — | Same as the draft |
| Re-runnable | Not written to be | Yes (DO-blocks) |
| `updated_at` default | `DEFAULT now()` | No database default. This matches `prisma migrate diff` (Prisma sets it on write). |
| Foreign keys to `users`, RLS | None | None |

## Recommendations before any production approval

1. Amend the 0037 rollback so it restores the 0033 event-type constraint.
2. Consider adding the new CHECK constraints `NOT VALID` and validating them separately.
3. Add foreign keys from `attendance_records.student_id` and `recorded_by` to `users`, and add an RLS policy matching `live_classes`.
4. Restore a production backup and confirm it works, then apply to a staging database, then get explicit production approval (see `07-PRODUCTION-MIGRATION-READINESS.md`).
