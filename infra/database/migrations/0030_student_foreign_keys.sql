-- =============================================================================
-- 0030_student_foreign_keys.sql
-- STATUS: NOT APPLIED to any hosted database. Review, run the preflight, then apply by hand.
--
-- assignment_submissions, examination_attempts and examination_results.student_id referenced the
-- legacy students table (from 0001). The application stores users.id and never writes to students,
-- so students could not submit assignments or start examinations.
--
-- All-or-nothing (single transaction), safe to run twice. No table, column or row is changed or removed.
-- Read-only preflight (expect the three definitions and zero orphans):
--   select conrelid::regclass, pg_get_constraintdef(oid) from pg_constraint where conname in
--     ('assignment_submissions_student_id_fkey','examination_attempts_student_id_fkey','examination_results_student_id_fkey');
--   select 'assignment_submissions' t, count(*) from assignment_submissions x where not exists (select 1 from users u where u.id = x.student_id)
--   union all select 'examination_attempts', count(*) from examination_attempts x where not exists (select 1 from users u where u.id = x.student_id)
--   union all select 'examination_results', count(*) from examination_results x where not exists (select 1 from users u where u.id = x.student_id);
--
-- Rollback: the same statements with "students(id)" in place of "users(id)". It only succeeds while no
-- row has been written since, and it brings the failure back.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- Refuse to run if a row holds something that is not a user ID: it would need mapping first.
DO $$
DECLARE
    t text;
    orphans bigint;
BEGIN
    FOREACH t IN ARRAY ARRAY['assignment_submissions', 'examination_attempts', 'examination_results'] LOOP
        EXECUTE format('SELECT count(*) FROM %I x WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = x.student_id)', t)
            INTO orphans;
        IF orphans > 0 THEN
            RAISE EXCEPTION '0030 aborted: % rows in % have a student_id that is not a user', orphans, t;
        END IF;
    END LOOP;
END $$;

ALTER TABLE assignment_submissions
    DROP CONSTRAINT IF EXISTS assignment_submissions_student_id_fkey,
    ADD CONSTRAINT assignment_submissions_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE examination_attempts
    DROP CONSTRAINT IF EXISTS examination_attempts_student_id_fkey,
    ADD CONSTRAINT examination_attempts_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE examination_results
    DROP CONSTRAINT IF EXISTS examination_results_student_id_fkey,
    ADD CONSTRAINT examination_results_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;

COMMIT;
