-- =============================================================================
-- EDU-016: Academic Enrolment, Student-Class Mapping & Course Registration
-- Migration: 0011_edu016_academic_enrolments.sql
-- Depends on: 0010_edu015_academic_calendars.sql
-- =============================================================================

BEGIN;

-- Separate classroom/cohort entity (do not reuse grade master record as a classroom)
CREATE TABLE IF NOT EXISTS academic_classes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
    academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    curriculum_id uuid REFERENCES curricula(id) ON DELETE SET NULL,
    education_level_id uuid NOT NULL REFERENCES education_levels(id) ON DELETE RESTRICT,
    grade_id uuid REFERENCES grades(id) ON DELETE SET NULL,
    class_code varchar(64) NOT NULL,
    class_name varchar(150) NOT NULL,
    capacity integer NOT NULL DEFAULT 40,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (academic_year_id, class_code)
);

CREATE TABLE IF NOT EXISTS student_enrolments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    academic_year_id uuid REFERENCES academic_years(id) ON DELETE RESTRICT,
    curriculum_id uuid REFERENCES curricula(id) ON DELETE RESTRICT,
    pathway_id uuid NOT NULL REFERENCES education_pathways(id) ON DELETE RESTRICT,
    education_level_id uuid NOT NULL REFERENCES education_levels(id) ON DELETE RESTRICT,
    grade_id uuid REFERENCES grades(id) ON DELETE SET NULL,
    enrolment_number varchar(64) NOT NULL UNIQUE,
    enrolment_type varchar(32) NOT NULL CHECK (enrolment_type IN ('INSTITUTION', 'DIRECT')),
    enrolment_date date NOT NULL DEFAULT CURRENT_DATE,
    status varchar(32) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'COMPLETED', 'WITHDRAWN')),
    approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
    approved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_enrolments_student ON student_enrolments(student_id, status);
CREATE INDEX IF NOT EXISTS idx_student_enrolments_inst ON student_enrolments(institution_id, status);

CREATE TABLE IF NOT EXISTS student_subject_enrolments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_enrolment_id uuid NOT NULL REFERENCES student_enrolments(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    is_mandatory boolean NOT NULL DEFAULT true,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DROPPED', 'COMPLETED')),
    enrolled_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_enrolment_id, subject_id)
);

CREATE TABLE IF NOT EXISTS student_course_enrolments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_enrolment_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
    course_version_id uuid REFERENCES course_versions(id) ON DELETE RESTRICT,
    enrolment_source varchar(32) NOT NULL CHECK (enrolment_source IN ('INSTITUTION', 'DIRECT', 'ADMIN')),
    start_date date NOT NULL DEFAULT CURRENT_DATE,
    expected_end_date date,
    actual_end_date date,
    status varchar(32) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'COMPLETED', 'DROPPED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_crs_enrol_student ON student_course_enrolments(student_id, status);

CREATE TABLE IF NOT EXISTS student_class_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_enrolment_id uuid NOT NULL REFERENCES student_enrolments(id) ON DELETE CASCADE,
    class_id uuid NOT NULL REFERENCES academic_classes(id) ON DELETE RESTRICT,
    academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'TRANSFERRED', 'INACTIVE'))
);

CREATE TABLE IF NOT EXISTS enrolment_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_pathway_id uuid REFERENCES education_pathways(id) ON DELETE SET NULL,
    requested_course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    requested_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status varchar(32) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    rejection_reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS academic_transfers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_enrolment_id uuid NOT NULL REFERENCES student_enrolments(id) ON DELETE CASCADE,
    from_class_id uuid REFERENCES academic_classes(id) ON DELETE SET NULL,
    to_class_id uuid NOT NULL REFERENCES academic_classes(id) ON DELETE RESTRICT,
    transfer_date date NOT NULL DEFAULT CURRENT_DATE,
    transfer_reason text,
    approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO permissions (code, resource, action, module, description)
VALUES
    ('enrolment.manage', 'enrolment', 'manage', 'enrolments', 'Create and manage student enrolments and transfers'),
    ('enrolment.approve', 'enrolment', 'approve', 'enrolments', 'Approve or reject student enrolment requests')
ON CONFLICT (code) DO NOTHING;

COMMIT;
