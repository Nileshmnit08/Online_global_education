-- =============================================================================
-- EDU-014: Subject, Course, Chapter & Learning Objective Management
-- Incremental Migration: 0009_edu014_course_content_structure.sql
-- Depends on: 0008_edu013_academic_master_data.sql
-- =============================================================================

BEGIN;

-- 1. Extend subject_categories
ALTER TABLE subject_categories
    ALTER COLUMN vertical_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS category_code varchar(64),
    ADD COLUMN IF NOT EXISTS category_name varchar(120),
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 2. Extend courses
ALTER TABLE courses
    ADD COLUMN IF NOT EXISTS estimated_duration_hours numeric(6,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS language_code varchar(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- 3. course_chapters
CREATE TABLE IF NOT EXISTS course_chapters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    chapter_code varchar(64) NOT NULL,
    chapter_name varchar(200) NOT NULL,
    description text,
    sequence_order integer NOT NULL DEFAULT 0,
    estimated_duration_minutes integer NOT NULL DEFAULT 0,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (course_id, chapter_code)
);

CREATE INDEX IF NOT EXISTS idx_course_chapters_course ON course_chapters(course_id, sequence_order);

-- 4. chapter_topics (supports hierarchical parent_topic_id for subtopics)
CREATE TABLE IF NOT EXISTS chapter_topics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chapter_id uuid NOT NULL REFERENCES course_chapters(id) ON DELETE CASCADE,
    parent_topic_id uuid REFERENCES chapter_topics(id) ON DELETE CASCADE,
    topic_code varchar(64) NOT NULL,
    topic_name varchar(200) NOT NULL,
    description text,
    sequence_order integer NOT NULL DEFAULT 0,
    estimated_duration_minutes integer NOT NULL DEFAULT 0,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (chapter_id, topic_code),
    CHECK (parent_topic_id IS NULL OR parent_topic_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_chapter_topics_chapter ON chapter_topics(chapter_id, sequence_order);

-- 5. Extend learning_objectives
ALTER TABLE learning_objectives
    ADD COLUMN IF NOT EXISTS chapter_topic_id uuid REFERENCES chapter_topics(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS learning_domain varchar(64) NOT NULL DEFAULT 'KNOWLEDGE',
    ADD COLUMN IF NOT EXISTS proficiency_level varchar(32) NOT NULL DEFAULT 'BASIC';

-- 6. competencies
CREATE TABLE IF NOT EXISTS competencies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    competency_code varchar(64) NOT NULL UNIQUE,
    competency_name varchar(200) NOT NULL,
    description text,
    competency_category varchar(64) NOT NULL DEFAULT 'KNOWLEDGE',
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. learning_objective_competencies
CREATE TABLE IF NOT EXISTS learning_objective_competencies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    objective_id uuid NOT NULL REFERENCES learning_objectives(id) ON DELETE CASCADE,
    competency_id uuid NOT NULL REFERENCES competencies(id) ON DELETE CASCADE,
    proficiency_target varchar(32) NOT NULL DEFAULT 'INTERMEDIATE',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (objective_id, competency_id)
);

-- 8. course_versions
CREATE TABLE IF NOT EXISTS course_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    version_number integer NOT NULL,
    change_summary text,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    published_at timestamptz,
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (course_id, version_number)
);

-- 9. course_prerequisites
CREATE TABLE IF NOT EXISTS course_prerequisites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    prerequisite_course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    requirement_type varchar(32) NOT NULL DEFAULT 'REQUIRED' CHECK (requirement_type IN ('REQUIRED', 'RECOMMENDED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (course_id, prerequisite_course_id),
    CHECK (course_id <> prerequisite_course_id)
);

COMMIT;
