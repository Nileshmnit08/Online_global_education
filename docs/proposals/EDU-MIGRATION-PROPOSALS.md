# Migration proposals (NOT applied, NOT in `prisma/migrations`)

Nothing here has been run on any database. Each needs explicit approval, a review of production data, and a staging dry run first.

## A. Per-subject expertise approval (from EDU-TUTOR-PROFILE-007)
Today `tutor_subject_expertise` has no status; approval exists only at tutor-profile level.

```sql
ALTER TABLE tutor_subject_expertise
  ADD COLUMN status           varchar(16) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN reviewed_by      uuid NULL,
  ADD COLUMN reviewed_at      timestamptz NULL,
  ADD COLUMN rejection_reason text NULL,
  ADD CONSTRAINT tutor_subject_expertise_status_chk CHECK (status IN ('PENDING','APPROVED','REJECTED'));

-- Backfill: rows of already-approved tutor profiles keep working in the Course Builder.
UPDATE tutor_subject_expertise e
   SET status = 'APPROVED', reviewed_at = now()
  FROM tutor_profiles p
 WHERE p.id = e.tutor_id AND p.verification_status = 'VERIFIED';
```
(Confirm the real `verification_status` value before use.) Code changes that go with it:
- Admin routes `POST /admin/tutors/:profileId/expertise/:id/approve|reject`, same roles as profile review, writing the existing verification history.
- Tutor writes always create PENDING and can never set `status`.
- Course Builder offers only APPROVED expertise.
- Rollback: drop the constraint and the four columns; no data outside them changes.
- Risk: the backfill decides which existing tutors can keep creating courses; review the row counts first.

## B. Foreign-key indexes (from EDU-PERF-001)
Evidence: 360 of 539 foreign keys lack a leading index; a 600k-row scratch table went from 73.5 ms to 1.06 ms with one. **Production row counts and `EXPLAIN (ANALYZE, BUFFERS)` on real data are needed before choosing.** Candidates:

```sql
-- Run each outside a transaction (Prisma migrate wraps in one; apply by hand or split).
CREATE INDEX CONCURRENTLY IF NOT EXISTS student_course_enrolments_course_id_idx ON student_course_enrolments (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS examination_results_student_id_idx     ON examination_results (student_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS examination_attempts_student_id_idx    ON examination_attempts (student_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS live_classes_course_id_idx             ON live_classes (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS courses_tutor_id_idx                   ON courses (tutor_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS assignments_tutor_id_idx               ON assignments (tutor_id);
```
Check `student_learning_events (student_id, course_id)` against existing indexes first. Each index costs storage and write time; drop any that `pg_stat_user_indexes` shows unused after a trial. Rollback: `DROP INDEX CONCURRENTLY`. The Prisma schema `@@index` entries must be added in the same change so `migrate` does not drift.
