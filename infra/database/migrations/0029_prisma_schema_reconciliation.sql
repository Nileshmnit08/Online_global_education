-- =============================================================================
-- 0029_prisma_schema_reconciliation.sql
-- STATUS: found ALREADY APPLIED to the Supabase database on 2026-12-11, outside
-- the drafting session. DO NOT RUN AGAIN (a second run fails and rolls back).
-- Review notes, rollback and open items: docs/database/0029-schema-reconciliation-review.md
--
-- Forward-only, run once, all-or-nothing (single transaction).
-- No DROP TABLE, no DROP COLUMN, no data rewrites.
-- Written for empty target tables (verified 2026-12-11). The preflight block
-- aborts the whole migration if that is no longer true.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- -----------------------------------------------------------------------------
-- 0. Preflight: refuse to run if any table being tightened now holds rows
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    t text;
    has_rows boolean;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'education_levels', 'course_lessons', 'lesson_content_blocks', 'learning_resources',
        'lesson_resource_links', 'content_publication_reviews', 'content_access_rules',
        'content_audit_logs', 'assignments', 'assignment_evaluations', 'question_options',
        'examination_results', 'notifications', 'notification_preferences',
        'tutor_qualifications', 'tutor_experience', 'question_banks', 'questions',
        'examinations', 'examination_attempts', 'courses', 'tutor_reviews'
    ] LOOP
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)', t) INTO has_rows;
        IF has_rows THEN
            RAISE EXCEPTION '0029 aborted: table % is not empty; review the migration before applying', t;
        END IF;
    END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- A. Missing Prisma columns (28): rename existing equivalents, add the rest
-- -----------------------------------------------------------------------------

-- EducationLevel
ALTER TABLE education_levels RENAME COLUMN sort_order TO sequence_order;

-- CourseLesson
ALTER TABLE course_lessons RENAME COLUMN estimated_duration_minutes TO duration_minutes;
ALTER TABLE course_lessons
    ADD COLUMN lesson_type varchar(32) NOT NULL,
    ADD COLUMN is_preview boolean NOT NULL DEFAULT false,
    ADD COLUMN is_mandatory boolean NOT NULL DEFAULT true,
    ADD COLUMN learning_objectives jsonb NOT NULL DEFAULT '[]'::jsonb,
    ALTER COLUMN title TYPE varchar(255),
    ALTER COLUMN status TYPE varchar(32);

-- LessonContentBlock
ALTER TABLE lesson_content_blocks RENAME COLUMN content_json TO content_payload;
ALTER TABLE lesson_content_blocks ALTER COLUMN title TYPE varchar(255);

-- LearningResource
ALTER TABLE learning_resources RENAME COLUMN resource_name TO title;
ALTER TABLE learning_resources RENAME COLUMN checksum TO checksum_sha256;
ALTER TABLE learning_resources RENAME COLUMN malware_scan_status TO scan_status;
ALTER TABLE learning_resources RENAME COLUMN resource_status TO status;
ALTER TABLE learning_resources
    ADD COLUMN external_url varchar(1000),
    ADD COLUMN duration_seconds integer,
    ADD COLUMN access_level varchar(32) NOT NULL DEFAULT 'ENROLLED',
    ALTER COLUMN title TYPE varchar(255),
    ALTER COLUMN scan_status TYPE varchar(32),
    ALTER COLUMN status TYPE varchar(32);

-- LessonResourceLink
ALTER TABLE lesson_resource_links RENAME COLUMN sequence_number TO display_order;
ALTER TABLE lesson_resource_links
    ADD COLUMN is_downloadable boolean NOT NULL DEFAULT false;

-- ContentPublicationReview
ALTER TABLE content_publication_reviews RENAME COLUMN review_status TO decision;
ALTER TABLE content_publication_reviews RENAME COLUMN reviewer_comments TO review_notes;
ALTER TABLE content_publication_reviews
    ADD COLUMN course_version_id uuid,
    ALTER COLUMN decision TYPE varchar(32);

-- ContentAccessRule: the application only creates course-level rules
ALTER TABLE content_access_rules RENAME COLUMN content_id TO course_id;
ALTER TABLE content_access_rules
    ALTER COLUMN content_type SET DEFAULT 'COURSE',
    ADD COLUMN course_version_id uuid,
    ADD COLUMN requires_enrolment boolean NOT NULL DEFAULT true,
    ADD COLUMN allow_preview_lessons boolean NOT NULL DEFAULT true,
    ADD COLUMN allow_downloads boolean NOT NULL DEFAULT false;

-- ContentAuditLog
ALTER TABLE content_audit_logs RENAME COLUMN action TO action_type;
ALTER TABLE content_audit_logs RENAME COLUMN content_type TO entity_type;
ALTER TABLE content_audit_logs RENAME COLUMN content_id TO entity_id;
ALTER TABLE content_audit_logs
    ADD COLUMN details jsonb NOT NULL DEFAULT '{}'::jsonb,
    ALTER COLUMN action_type TYPE varchar(64);

-- -----------------------------------------------------------------------------
-- B. Database-only required columns: keep NOT NULL and supply a derived value
-- -----------------------------------------------------------------------------

CREATE FUNCTION set_lesson_resource_link_title() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.display_title IS NULL THEN
        SELECT left(r.title, 200) INTO NEW.display_title
        FROM learning_resources r WHERE r.id = NEW.resource_id;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_lesson_resource_links_title
    BEFORE INSERT ON lesson_resource_links
    FOR EACH ROW EXECUTE FUNCTION set_lesson_resource_link_title();

CREATE FUNCTION set_learning_resource_file_name() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.original_file_name IS NULL AND NEW.storage_key IS NOT NULL THEN
        NEW.original_file_name := right(regexp_replace(NEW.storage_key, '^.*/', ''), 255);
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_learning_resources_file_name
    BEFORE INSERT ON learning_resources
    FOR EACH ROW EXECUTE FUNCTION set_learning_resource_file_name();

CREATE FUNCTION set_question_option_label() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.option_label IS NULL THEN
        NEW.option_label := NEW.sequence_number::text;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_question_options_label
    BEFORE INSERT ON question_options
    FOR EACH ROW EXECUTE FUNCTION set_question_option_label();

-- -----------------------------------------------------------------------------
-- C. CONSTRAINT RELAXATIONS: approve each one explicitly
-- -----------------------------------------------------------------------------

-- C1. Superseded columns. The requirement moves to the replacement column,
--     which is NOT NULL already or is made NOT NULL in section D.
ALTER TABLE assignments ALTER COLUMN tutor_id DROP NOT NULL;                         -- replaced by created_by
ALTER TABLE assignment_evaluations ALTER COLUMN evaluator_user_id DROP NOT NULL;     -- replaced by evaluator_id
ALTER TABLE assignment_evaluations ALTER COLUMN score DROP NOT NULL;                 -- replaced by marks_obtained
ALTER TABLE question_options ALTER COLUMN question_version_id DROP NOT NULL;         -- replaced by question_id
ALTER TABLE examination_results ALTER COLUMN total_score DROP NOT NULL;              -- replaced by marks_obtained
ALTER TABLE examination_results ALTER COLUMN passed DROP NOT NULL;                   -- replaced by pass_status

-- C2. Link resources have no uploaded file. Require either a URL or full file metadata.
ALTER TABLE learning_resources
    ALTER COLUMN storage_key DROP NOT NULL,
    ALTER COLUMN mime_type DROP NOT NULL,
    ALTER COLUMN file_size_bytes DROP NOT NULL,
    ALTER COLUMN original_file_name DROP NOT NULL,
    ADD CONSTRAINT learning_resources_file_or_url_check CHECK (
        external_url IS NOT NULL
        OR (storage_key IS NOT NULL AND mime_type IS NOT NULL
            AND file_size_bytes IS NOT NULL AND original_file_name IS NOT NULL)
    );

-- C3. Optional in the Prisma model, and the services send NULL when omitted.
ALTER TABLE lesson_content_blocks ALTER COLUMN title DROP NOT NULL;
ALTER TABLE question_banks ALTER COLUMN subject_id DROP NOT NULL;

-- -----------------------------------------------------------------------------
-- D. Tightening: match Prisma's required fields and unique constraints
-- -----------------------------------------------------------------------------
ALTER TABLE notifications
    ALTER COLUMN recipient_user_id SET NOT NULL,
    ALTER COLUMN notification_type SET NOT NULL,
    ALTER COLUMN category SET NOT NULL,
    ALTER COLUMN title SET NOT NULL,
    ALTER COLUMN message SET NOT NULL,
    ALTER COLUMN source_module SET NOT NULL;
ALTER TABLE notification_preferences ALTER COLUMN notification_category SET NOT NULL;
ALTER TABLE tutor_qualifications
    ALTER COLUMN qualification_name SET NOT NULL,
    ALTER COLUMN institution_name SET NOT NULL;
ALTER TABLE tutor_experience
    ALTER COLUMN organisation_name SET NOT NULL,
    ALTER COLUMN designation SET NOT NULL;
ALTER TABLE assignments
    ALTER COLUMN created_by SET NOT NULL,
    ALTER COLUMN start_at SET NOT NULL,
    ALTER COLUMN due_at SET NOT NULL;
ALTER TABLE assignment_evaluations ALTER COLUMN evaluator_id SET NOT NULL;
ALTER TABLE question_banks ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE questions
    ALTER COLUMN question_text SET NOT NULL,
    ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE question_options ALTER COLUMN question_id SET NOT NULL;
ALTER TABLE examinations
    ALTER COLUMN start_at SET NOT NULL,
    ALTER COLUMN end_at SET NOT NULL,
    ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE examination_attempts ALTER COLUMN server_deadline_at SET NOT NULL;

CREATE UNIQUE INDEX course_lessons_module_id_sequence_number_key ON course_lessons (module_id, sequence_number);
CREATE UNIQUE INDEX lesson_content_blocks_lesson_id_sequence_number_key ON lesson_content_blocks (lesson_id, sequence_number);
CREATE UNIQUE INDEX courses_course_code_key ON courses (course_code);
CREATE UNIQUE INDEX notifications_idempotency_key_key ON notifications (idempotency_key);
CREATE UNIQUE INDEX tutor_reviews_entitlement_id_key ON tutor_reviews (entitlement_id);

COMMIT;
