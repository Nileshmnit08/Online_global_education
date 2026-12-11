-- =============================================================================
-- EDU-015: Academic Calendar, Academic Year, Terms & Scheduling Foundation
-- Migration: 0010_edu015_academic_calendars.sql
-- Depends on: 0009_edu014_course_content_structure.sql
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS academic_calendars (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    calendar_code varchar(64) NOT NULL UNIQUE,
    calendar_name varchar(200) NOT NULL,
    country_id uuid REFERENCES countries(id) ON DELETE SET NULL,
    institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
    education_system_id uuid REFERENCES education_systems(id) ON DELETE SET NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    calendar_type varchar(32) NOT NULL CHECK (calendar_type IN ('SCHOOL', 'PROFESSIONAL', 'INSTITUTION')),
    allow_overlapping_cohorts boolean NOT NULL DEFAULT false,
    status varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acad_cal_institution ON academic_calendars(institution_id);

CREATE TABLE IF NOT EXISTS academic_years (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    calendar_id uuid NOT NULL REFERENCES academic_calendars(id) ON DELETE CASCADE,
    year_name varchar(64) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'ACTIVE', 'COMPLETED')),
    is_current boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (start_date < end_date)
);

CREATE INDEX IF NOT EXISTS idx_acad_years_calendar ON academic_years(calendar_id);

CREATE TABLE IF NOT EXISTS academic_terms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    term_name varchar(120) NOT NULL,
    term_type varchar(32) NOT NULL CHECK (term_type IN ('SEMESTER', 'TRIMESTER', 'QUARTER', 'TERM')),
    sequence_order integer NOT NULL DEFAULT 1,
    start_date date NOT NULL,
    end_date date NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (start_date < end_date)
);

CREATE INDEX IF NOT EXISTS idx_acad_terms_year ON academic_terms(academic_year_id, sequence_order);

CREATE TABLE IF NOT EXISTS academic_calendar_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    calendar_id uuid NOT NULL REFERENCES academic_calendars(id) ON DELETE CASCADE,
    academic_year_id uuid REFERENCES academic_years(id) ON DELETE SET NULL,
    term_id uuid REFERENCES academic_terms(id) ON DELETE SET NULL,
    event_name varchar(200) NOT NULL,
    event_type varchar(32) NOT NULL CHECK (event_type IN ('HOLIDAY', 'EXAM', 'CLASS', 'EVENT', 'DEADLINE')),
    start_datetime timestamptz NOT NULL,
    end_datetime timestamptz NOT NULL,
    is_all_day boolean NOT NULL DEFAULT false,
    description text,
    visibility varchar(32) NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PRIVATE', 'INSTITUTION', 'PUBLIC')),
    status varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'CANCELLED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (start_datetime <= end_datetime)
);

CREATE INDEX IF NOT EXISTS idx_acad_events_cal_dates ON academic_calendar_events(calendar_id, start_datetime, end_datetime);

CREATE TABLE IF NOT EXISTS holiday_calendars (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    country_id uuid NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    region_code varchar(32),
    holiday_name varchar(200) NOT NULL,
    holiday_date date NOT NULL,
    holiday_type varchar(32) NOT NULL CHECK (holiday_type IN ('PUBLIC', 'REGIONAL', 'OPTIONAL')),
    source varchar(120) NOT NULL DEFAULT 'MANUAL',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_holiday_country_date ON holiday_calendars(country_id, holiday_date);

CREATE TABLE IF NOT EXISTS academic_calendar_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    calendar_id uuid NOT NULL REFERENCES academic_calendars(id) ON DELETE CASCADE,
    version_number integer NOT NULL,
    change_summary text,
    status varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    published_at timestamptz,
    published_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (calendar_id, version_number)
);

COMMIT;
