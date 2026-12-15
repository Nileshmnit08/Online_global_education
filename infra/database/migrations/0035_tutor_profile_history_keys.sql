-- EDU-WEB-037: tutor qualifications and experience must belong to tutor_profiles.
--
-- 0001 created both tables against the legacy "tutors" table. 0018 declared them against tutor_profiles, but with
-- CREATE TABLE IF NOT EXISTS, so the old foreign keys stayed. The application stores tutor_profiles ids, so every
-- insert failed. Forward-only, and safe to run again. No row is changed: if any row points elsewhere, adding the
-- constraint fails and the whole transaction is rolled back.
BEGIN;

ALTER TABLE tutor_qualifications
    DROP CONSTRAINT IF EXISTS tutor_qualifications_tutor_id_fkey,
    ADD CONSTRAINT tutor_qualifications_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE;

ALTER TABLE tutor_experience
    DROP CONSTRAINT IF EXISTS tutor_experience_tutor_id_fkey,
    ADD CONSTRAINT tutor_experience_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE;

COMMIT;
