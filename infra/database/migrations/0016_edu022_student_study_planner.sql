-- =============================================================================
-- EDU-022: Student Learning Activity, Study Planner & Personal Learning Goals
-- Migration: 0016_edu022_student_study_planner.sql
-- Depends on: 0015_edu021_parent_dashboard_monitoring.sql
-- =============================================================================

BEGIN;

-- 1. Student Study Activities
CREATE TABLE IF NOT EXISTS student_study_activities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    academic_context_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    academic_unit_id uuid REFERENCES academic_units(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    description text,
    activity_type varchar(32) NOT NULL DEFAULT 'SELF_STUDY'
        CHECK (activity_type IN (
            'SELF_STUDY',
            'REVISION',
            'PRACTICE',
            'ASSIGNMENT_PREPARATION',
            'EXAM_PREPARATION',
            'READING',
            'VIDEO_LEARNING',
            'OTHER'
        )),
    priority varchar(16) NOT NULL DEFAULT 'MEDIUM'
        CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
    scheduled_start_at timestamptz NOT NULL,
    scheduled_end_at timestamptz NOT NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    activity_status varchar(32) NOT NULL DEFAULT 'PLANNED'
        CHECK (activity_status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED', 'CANCELLED')),
    completed_at timestamptz,
    reminder_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (scheduled_end_at > scheduled_start_at)
);

CREATE INDEX IF NOT EXISTS idx_ssa_student_schedule ON student_study_activities(student_id, scheduled_start_at);
CREATE INDEX IF NOT EXISTS idx_ssa_student_status ON student_study_activities(student_id, activity_status);

-- 2. Student Personal Learning Goals
CREATE TABLE IF NOT EXISTS student_learning_goals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    academic_context_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    goal_type varchar(32) NOT NULL
        CHECK (goal_type IN (
            'STUDY_DURATION',
            'COURSE_COMPLETION',
            'CHAPTER_COMPLETION',
            'TOPIC_COMPLETION',
            'PRACTICE_COUNT',
            'CUSTOM'
        )),
    title varchar(200) NOT NULL,
    description text,
    target_value numeric(10, 2) NOT NULL CHECK (target_value > 0),
    current_value numeric(10, 2) NOT NULL DEFAULT 0 CHECK (current_value >= 0),
    measurement_unit varchar(32) NOT NULL DEFAULT 'HOURS',
    start_date date NOT NULL,
    target_date date NOT NULL,
    goal_status varchar(32) NOT NULL DEFAULT 'NOT_STARTED'
        CHECK (goal_status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'EXPIRED')),
    completion_source varchar(32) NOT NULL DEFAULT 'MANUAL'
        CHECK (completion_source IN ('MANUAL', 'TRUSTED_MODULE')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (target_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_slg_student_status ON student_learning_goals(student_id, goal_status);

-- 3. Student Study Sessions (timer & manual offline tracking)
CREATE TABLE IF NOT EXISTS student_study_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    academic_context_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    study_activity_id uuid REFERENCES student_study_activities(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    started_at timestamptz NOT NULL,
    ended_at timestamptz,
    duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
    session_source varchar(16) NOT NULL DEFAULT 'TIMER'
        CHECK (session_source IN ('TIMER', 'MANUAL')),
    session_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (session_status IN ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED')),
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sss_student_started ON student_study_sessions(student_id, started_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sss_student_active_timer
    ON student_study_sessions(student_id)
    WHERE session_source = 'TIMER' AND session_status IN ('ACTIVE', 'PAUSED');

-- 4. Student Learning Activity Events Timeline
CREATE TABLE IF NOT EXISTS student_learning_activity_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    academic_context_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    event_type varchar(64) NOT NULL,
    source_module varchar(64) NOT NULL DEFAULT 'STUDY_PLANNER',
    source_record_id uuid,
    event_title varchar(255) NOT NULL,
    event_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_slae_student_occurred ON student_learning_activity_events(student_id, occurred_at DESC);

-- 5. Student Study Reminder Preferences
CREATE TABLE IF NOT EXISTS student_study_reminder_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reminder_type varchar(48) NOT NULL
        CHECK (reminder_type IN (
            'UPCOMING_ACTIVITY',
            'OVERDUE_ACTIVITY',
            'GOAL_DEADLINE',
            'WEEKLY_TARGET'
        )),
    enabled boolean NOT NULL DEFAULT true,
    reminder_offset_minutes integer NOT NULL DEFAULT 15 CHECK (reminder_offset_minutes >= 0),
    quiet_hours_start varchar(8),
    quiet_hours_end varchar(8),
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, reminder_type)
);

CREATE INDEX IF NOT EXISTS idx_ssrp_student_id ON student_study_reminder_preferences(student_id);

COMMIT;
