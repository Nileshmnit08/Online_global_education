-- =============================================================================
-- EDU-026: Tutor Availability, Working Hours, Calendar & Scheduling Preferences
-- Migration: 0019_edu026_tutor_availability_scheduling.sql
-- Depends on: 0018_edu025_tutor_onboarding_verification.sql
-- =============================================================================

BEGIN;

-- 1. Tutor Availability Rules (recurring weekly / custom schedules)
CREATE TABLE IF NOT EXISTS tutor_availability_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    rule_name varchar(160) NOT NULL,
    recurrence_type varchar(32) NOT NULL DEFAULT 'WEEKLY'
        CHECK (recurrence_type IN ('WEEKLY', 'CUSTOM')),
    effective_from date NOT NULL,
    effective_until date,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    rule_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (rule_status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (effective_until IS NULL OR effective_until >= effective_from)
);

CREATE INDEX IF NOT EXISTS idx_tar_tutor_status ON tutor_availability_rules(tutor_id, rule_status);

-- 2. Tutor Availability Windows (multiple windows per weekday, optional subject/course scope)
CREATE TABLE IF NOT EXISTS tutor_availability_windows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    availability_rule_id uuid NOT NULL REFERENCES tutor_availability_rules(id) ON DELETE CASCADE,
    weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    start_time varchar(8) NOT NULL,
    end_time varchar(8) NOT NULL,
    academic_pathway_id uuid REFERENCES education_pathways(id) ON DELETE SET NULL,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    education_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_taw_rule_weekday ON tutor_availability_windows(availability_rule_id, weekday);

-- 3. Tutor Availability Exceptions (extra availability, blocked time, holiday, personal leave)
CREATE TABLE IF NOT EXISTS tutor_availability_exceptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    exception_type varchar(32) NOT NULL
        CHECK (exception_type IN ('EXTRA_AVAILABILITY', 'BLOCKED_TIME', 'HOLIDAY', 'PERSONAL_LEAVE')),
    start_at timestamptz NOT NULL,
    end_at timestamptz NOT NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    reason text,
    created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_tae_tutor_range ON tutor_availability_exceptions(tutor_id, start_at, end_at);

-- 4. Tutor Leave Requests
CREATE TABLE IF NOT EXISTS tutor_leave_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    start_date date NOT NULL,
    end_date date NOT NULL,
    leave_reason text NOT NULL,
    leave_status varchar(24) NOT NULL DEFAULT 'PENDING'
        CHECK (leave_status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    review_notes text,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_tlr_tutor_status ON tutor_leave_requests(tutor_id, leave_status);

-- 5. Tutor Scheduling Preferences
CREATE TABLE IF NOT EXISTS tutor_scheduling_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL UNIQUE REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    minimum_notice_minutes integer NOT NULL DEFAULT 120 CHECK (minimum_notice_minutes >= 0),
    maximum_booking_days integer NOT NULL DEFAULT 60 CHECK (maximum_booking_days >= 1),
    buffer_minutes integer NOT NULL DEFAULT 10 CHECK (buffer_minutes >= 0),
    maximum_sessions_per_day integer NOT NULL DEFAULT 8 CHECK (maximum_sessions_per_day >= 1),
    maximum_daily_teaching_minutes integer NOT NULL DEFAULT 480 CHECK (maximum_daily_teaching_minutes >= 30),
    maximum_consecutive_sessions integer NOT NULL DEFAULT 3 CHECK (maximum_consecutive_sessions >= 1),
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Tutor Session Duration Preferences
CREATE TABLE IF NOT EXISTS tutor_session_duration_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    is_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tutor_id, duration_minutes)
);

CREATE INDEX IF NOT EXISTS idx_tsdp_tutor_id ON tutor_session_duration_preferences(tutor_id);

COMMIT;
