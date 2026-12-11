-- =============================================================================
-- EDU-013: Academic Master Data & Education Hierarchy (0008_edu013_academic_master_data.sql)
-- Depends on: 0001_initial_schema.sql .. 0007_edu011_user_profiles.sql
-- =============================================================================

BEGIN;

-- 1. countries extension
ALTER TABLE countries
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 2. education_systems extension
ALTER TABLE education_systems
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 3. curricula extension (allow non-national curricula)
ALTER TABLE curricula
    ALTER COLUMN education_system_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS version varchar(32) NOT NULL DEFAULT '1.0',
    ADD COLUMN IF NOT EXISTS effective_from date,
    ADD COLUMN IF NOT EXISTS effective_to date;

-- 4. education_pathways
CREATE TABLE IF NOT EXISTS education_pathways (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pathway_code varchar(64) NOT NULL UNIQUE,
    pathway_name varchar(150) NOT NULL,
    pathway_type varchar(32) NOT NULL CHECK (pathway_type IN ('SCHOOL', 'PROFESSIONAL', 'SKILL')),
    description text,
    progression_model varchar(32) NOT NULL CHECK (progression_model IN ('GRADE', 'LEVEL', 'COMPETENCY', 'PREREQUISITE')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. education_levels extension
ALTER TABLE education_levels
    ALTER COLUMN curriculum_version_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS pathway_id uuid REFERENCES education_pathways(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS parent_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS status varchar(32) NOT NULL DEFAULT 'PUBLISHED';

-- 6. grades extension
ALTER TABLE grades
    ALTER COLUMN education_level_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS curriculum_id uuid REFERENCES curricula(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS grade_code varchar(64),
    ADD COLUMN IF NOT EXISTS grade_name varchar(120),
    ADD COLUMN IF NOT EXISTS sequence_order integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 7. subjects extension
ALTER TABLE subjects
    ALTER COLUMN category_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS subject_category varchar(100),
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 8. academic_subject_mappings
CREATE TABLE IF NOT EXISTS academic_subject_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    curriculum_id uuid REFERENCES curricula(id) ON DELETE CASCADE,
    pathway_id uuid REFERENCES education_pathways(id) ON DELETE CASCADE,
    education_level_id uuid NOT NULL REFERENCES education_levels(id) ON DELETE CASCADE,
    grade_id uuid REFERENCES grades(id) ON DELETE SET NULL,
    is_mandatory boolean NOT NULL DEFAULT true,
    sequence_order integer NOT NULL DEFAULT 0,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acad_subj_map_subject ON academic_subject_mappings(subject_id);
CREATE INDEX IF NOT EXISTS idx_acad_subj_map_level ON academic_subject_mappings(education_level_id);

-- 9. courses extension
ALTER TABLE courses
    ALTER COLUMN category_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS course_code varchar(64),
    ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS education_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS difficulty_level varchar(32) NOT NULL DEFAULT 'BEGINNER';

CREATE UNIQUE INDEX IF NOT EXISTS uq_courses_course_code ON courses(course_code) WHERE course_code IS NOT NULL;

-- 10. academic_units (CHAPTER / MODULE / TOPIC / SUBTOPIC)
CREATE TABLE IF NOT EXISTS academic_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    parent_unit_id uuid REFERENCES academic_units(id) ON DELETE CASCADE,
    unit_type varchar(32) NOT NULL CHECK (unit_type IN ('CHAPTER', 'MODULE', 'TOPIC', 'SUBTOPIC')),
    unit_name varchar(200) NOT NULL,
    description text,
    sequence_order integer NOT NULL DEFAULT 0,
    status varchar(32) NOT NULL DEFAULT 'PUBLISHED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_academic_units_course ON academic_units(course_id, sequence_order);

-- 11. learning_objectives extension
ALTER TABLE learning_objectives
    ALTER COLUMN topic_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS academic_unit_id uuid REFERENCES academic_units(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS objective_name varchar(255),
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS assessment_criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS status varchar(32) NOT NULL DEFAULT 'ACTIVE';

-- 12. academic_prerequisites extension
ALTER TABLE academic_prerequisites
    ALTER COLUMN topic_id DROP NOT NULL,
    ALTER COLUMN prerequisite_topic_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS source_entity_type varchar(32),
    ADD COLUMN IF NOT EXISTS source_entity_id uuid,
    ADD COLUMN IF NOT EXISTS target_entity_type varchar(32),
    ADD COLUMN IF NOT EXISTS target_entity_id uuid,
    ADD COLUMN IF NOT EXISTS prerequisite_type varchar(32) NOT NULL DEFAULT 'REQUIRED';

CREATE INDEX IF NOT EXISTS idx_acad_prereq_source ON academic_prerequisites(source_entity_type, source_entity_id);

-- Seed academic RBAC permissions
INSERT INTO permissions (code, resource, action, module, description)
VALUES
    ('academic.view', 'academic', 'view', 'academic', 'View academic master data'),
    ('academic.manage', 'academic', 'manage', 'academic', 'Create and edit academic master data'),
    ('academic.publish', 'academic', 'publish', 'academic', 'Publish or archive official curricula')
ON CONFLICT (code) DO NOTHING;

-- Seed initial academic master data (India, CBSE, School/Veterinary/Dairy Pathways)
INSERT INTO currencies (iso_code, name, symbol, minor_unit_digits)
VALUES ('INR', 'Indian Rupee', '₹', 2)
ON CONFLICT (iso_code) DO NOTHING;

INSERT INTO countries (iso_code_2, iso_code_3, name, phone_code, digital_consent_age, is_active)
VALUES ('IN', 'IND', 'India', '+91', 18, true)
ON CONFLICT (iso_code_2) DO NOTHING;

INSERT INTO education_pathways (pathway_code, pathway_name, pathway_type, description, progression_model, is_active)
VALUES
    ('SCHOOL_STD', 'School Education', 'SCHOOL', 'Grade 1 to Grade 12 school pathway', 'GRADE', true),
    ('VET_PRO', 'Veterinary Learning Pathway', 'PROFESSIONAL', 'Veterinary science & animal health pathway', 'COMPETENCY', true),
    ('DAIRY_PRO', 'Dairy Learning Pathway', 'PROFESSIONAL', 'Dairy farm management & nutrition pathway', 'LEVEL', true)
ON CONFLICT (pathway_code) DO NOTHING;

COMMIT;
