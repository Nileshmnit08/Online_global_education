-- =============================================================================
-- EDU-019: Student Profile, Onboarding & Learning Dashboard
-- Migration: 0013_edu019_student_onboarding_dashboard.sql
-- Depends on: 0012_edu017_academic_groups.sql
-- =============================================================================

BEGIN;

-- Extend student_profiles with onboarding & active dashboard context fields
ALTER TABLE student_profiles
    ADD COLUMN IF NOT EXISTS onboarding_status varchar(32) NOT NULL DEFAULT 'NOT_STARTED'
        CHECK (onboarding_status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
    ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz,
    ADD COLUMN IF NOT EXISTS preferred_language varchar(16),
    ADD COLUMN IF NOT EXISTS timezone varchar(64),
    ADD COLUMN IF NOT EXISTS profile_completion_percentage integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS active_enrolment_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL;

-- Create student_learning_preferences
CREATE TABLE IF NOT EXISTS student_learning_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    preferred_language varchar(16) NOT NULL DEFAULT 'en',
    preferred_learning_format varchar(32) NOT NULL DEFAULT 'HYBRID',
    preferred_study_time varchar(32) NOT NULL DEFAULT 'EVENING',
    accessibility_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
    notification_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Create student_onboarding_steps (for save & resume)
CREATE TABLE IF NOT EXISTS student_onboarding_steps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    step_code varchar(64) NOT NULL,
    step_status varchar(32) NOT NULL DEFAULT 'PENDING'
        CHECK (step_status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
    step_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, step_code)
);

CREATE INDEX IF NOT EXISTS idx_student_onboarding_steps_student
    ON student_onboarding_steps(student_id, step_code);

COMMIT;
