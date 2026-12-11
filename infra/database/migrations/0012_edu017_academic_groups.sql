-- =============================================================================
-- EDU-017: Class, Batch, Cohort & Academic Group Management
-- Migration: 0012_edu017_academic_groups.sql
-- Depends on: 0011_edu016_academic_enrolments.sql
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS academic_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_code varchar(64) NOT NULL UNIQUE,
    group_name varchar(200) NOT NULL,
    group_type varchar(32) NOT NULL CHECK (group_type IN ('CLASSROOM', 'BATCH', 'COHORT', 'STUDY_GROUP', 'ONE_TO_ONE')),
    institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
    academic_year_id uuid REFERENCES academic_years(id) ON DELETE SET NULL,
    education_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    grade_id uuid REFERENCES grades(id) ON DELETE SET NULL,
    pathway_id uuid REFERENCES education_pathways(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    parent_group_id uuid REFERENCES academic_groups(id) ON DELETE SET NULL,
    description text,
    capacity integer NOT NULL DEFAULT 40 CHECK (capacity >= 1),
    status varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'FULL', 'COMPLETED', 'ARCHIVED')),
    start_date date,
    end_date date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (parent_group_id IS NULL OR parent_group_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_acad_groups_inst ON academic_groups(institution_id, group_type, status);

CREATE TABLE IF NOT EXISTS academic_group_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES academic_groups(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enrolment_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    membership_role varchar(32) NOT NULL DEFAULT 'STUDENT' CHECK (membership_role IN ('STUDENT', 'LEADER')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    left_at timestamptz,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'TRANSFERRED', 'REMOVED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_active_membership
    ON academic_group_memberships(group_id, student_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_group_memberships_student ON academic_group_memberships(student_id, status);

CREATE TABLE IF NOT EXISTS group_instructors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES academic_groups(id) ON DELETE CASCADE,
    instructor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    instructor_role varchar(32) NOT NULL DEFAULT 'PRIMARY' CHECK (instructor_role IN ('PRIMARY', 'ASSISTANT', 'SUBSTITUTE')),
    assigned_from date NOT NULL DEFAULT CURRENT_DATE,
    assigned_to date,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    assigned_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_instructors_inst ON group_instructors(instructor_id, status);

CREATE TABLE IF NOT EXISTS group_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES academic_groups(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    instructor_id uuid REFERENCES users(id) ON DELETE SET NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_transfers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_group_id uuid REFERENCES academic_groups(id) ON DELETE SET NULL,
    to_group_id uuid NOT NULL REFERENCES academic_groups(id) ON DELETE RESTRICT,
    transfer_date date NOT NULL DEFAULT CURRENT_DATE,
    reason text,
    approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL UNIQUE REFERENCES academic_groups(id) ON DELETE CASCADE,
    allow_self_join boolean NOT NULL DEFAULT false,
    require_approval boolean NOT NULL DEFAULT true,
    allow_group_discussion boolean NOT NULL DEFAULT true,
    visibility varchar(32) NOT NULL DEFAULT 'INSTITUTION' CHECK (visibility IN ('PRIVATE', 'INSTITUTION', 'PUBLIC')),
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO permissions (code, resource, action, module, description)
VALUES
    ('group.manage', 'group', 'manage', 'academic', 'Manage classrooms, batches, cohorts, and group allocations')
ON CONFLICT (code) DO NOTHING;

COMMIT;
