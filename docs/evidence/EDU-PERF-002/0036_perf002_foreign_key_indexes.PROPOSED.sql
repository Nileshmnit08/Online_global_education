-- 0036_perf002_foreign_key_indexes.PROPOSED.sql
-- STATUS: PROPOSAL ONLY (EDU-PERF-002). Not placed in infra/database/migrations and NOT applied to any
-- shared or production database. Applying it needs separate, explicit approval.
--
-- Contents: 11 single-column btree indexes on foreign-key columns that have no index with that column
-- in the leading position, were measured at scale on a throwaway PostgreSQL, and are used by the API.
-- Evidence: docs/evidence/EDU-PERF-002/fk-experiments.json and fk-classification.json.
--
-- HOW TO APPLY (after approval)
--   * CREATE INDEX CONCURRENTLY cannot run inside a transaction block, so run this file with psql in
--     autocommit mode (the default for `psql -f`; do NOT use --single-transaction or -1).
--   * Connect directly to the database (Supabase "direct connection" or session pooler, port 5432),
--     not the transaction pooler (port 6543), and set `SET statement_timeout = 0;` for the session
--     (already done below) so a large build is not cancelled.
--   * Each statement is idempotent (IF NOT EXISTS). If a CONCURRENTLY build is interrupted it leaves an
--     INVALID index; list with the query at the bottom, DROP it and re-run the file.
--   * Builds take only a SHARE UPDATE EXCLUSIVE lock: reads and writes continue; schema changes and
--     VACUUM on the same table wait. Run in a low-traffic window and check the tables' row counts first.
--
-- WHY NOT MORE: the other 351 uncovered foreign keys were classified NOT_RECOMMENDED / LOW_PRIORITY /
-- NEEDS_INVESTIGATION in the audit (tiny tables, audit/actor columns never filtered on, or <2x measured
-- benefit). Each extra index adds write cost (measured +18% to +77% on bulk inserts) and storage.

SET statement_timeout = 0;
SET lock_timeout = '5s';

-- group_subjects: the table has no index at all besides its primary key.
-- Used by tutor course access (tutorCourseIds / tutorTeachingStats), tutor courses, students and analytics.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_course     ON group_subjects (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_group      ON group_subjects (group_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_instructor ON group_subjects (instructor_id);

-- group_instructors: only (instructor_id, status) exists; lookups by group go unindexed.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_instructors_group ON group_instructors (group_id);

-- student_course_enrolments: only (student_id, status) exists; per-course learner counts and the
-- tutor "my students" / oversight queries filter on course_id.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_enrolments_course ON student_course_enrolments (course_id);

-- tutor_subject_expertise: only (tutor_id) and the composite unique (tutor_id, ...) exist.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tutor_subject_expertise_course ON tutor_subject_expertise (course_id);

-- live_classes: only (tutor_id, scheduled_start_at) exists.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_live_classes_course ON live_classes (course_id);

-- student_course_progress: unique (student_id, course_id, course_version_id) leads with student_id.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_progress_course ON student_course_progress (course_id);

-- student_module_progress: unique (student_id, module_id) leads with student_id.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_module_progress_module ON student_module_progress (module_id);

-- examination_attempts: composite indexes lead with examination_id.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_examination_attempts_student ON examination_attempts (student_id);

-- certificates: unique (student_id, course_id) leads with student_id.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_certificates_course ON certificates (course_id);

-- Post-check (run manually): any index left INVALID by an interrupted CONCURRENTLY build.
--   SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid;
