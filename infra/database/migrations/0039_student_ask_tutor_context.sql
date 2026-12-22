-- EDU-STUDENT-ASK-TUTOR-001: learning questions ("Ask My Tutor") reuse tutor_enquiries. Additive and nullable/defaulted only:
-- the chapter and topic the question was asked from, how it was entered, the language the student spoke or typed in,
-- and a client request id so a repeated submission never creates a second question.
BEGIN;

ALTER TABLE tutor_enquiries
    ADD COLUMN IF NOT EXISTS module_id uuid REFERENCES course_modules(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS lesson_id uuid REFERENCES course_lessons(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS input_method varchar(8) NOT NULL DEFAULT 'TEXT'
        CHECK (input_method IN ('TEXT', 'VOICE')),
    ADD COLUMN IF NOT EXISTS input_language varchar(16),
    ADD COLUMN IF NOT EXISTS client_request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tutor_enquiries_client_request
    ON tutor_enquiries(student_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tutor_enquiries_tutor_recent ON tutor_enquiries(tutor_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_tutor_enquiries_student_recent ON tutor_enquiries(student_id, last_message_at DESC);

COMMIT;
