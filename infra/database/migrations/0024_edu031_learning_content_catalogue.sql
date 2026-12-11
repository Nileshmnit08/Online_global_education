-- =============================================================================
-- EDU-031: Course Catalogue, Learning Content & Digital Resource Management
-- Migration: 0024_edu031_learning_content_catalogue.sql
-- Depends on: 0023_edu030_tutor_reviews_reputation.sql
-- =============================================================================

BEGIN;

-- 1. Course Modules (compatible with pre-existing 0001 course_modules table)
CREATE TABLE IF NOT EXISTS course_modules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
    course_version_id uuid REFERENCES course_versions(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    description text,
    academic_unit_id uuid REFERENCES academic_units(id) ON DELETE SET NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    sequence_number integer NOT NULL DEFAULT 1,
    estimated_duration_minutes integer NOT NULL DEFAULT 0,
    status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED')),
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE course_modules
    ADD COLUMN IF NOT EXISTS course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS course_version_id uuid REFERENCES course_versions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS academic_unit_id uuid REFERENCES academic_units(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sequence_number integer NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS estimated_duration_minutes integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS status varchar(24) NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE course_modules
    ALTER COLUMN course_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cm_version_seq ON course_modules(course_version_id, sequence_number);

-- 2. Course Lessons
CREATE TABLE IF NOT EXISTS course_lessons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    module_id uuid NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    description text,
    academic_unit_id uuid REFERENCES academic_units(id) ON DELETE SET NULL,
    sequence_number integer NOT NULL DEFAULT 1,
    estimated_duration_minutes integer NOT NULL DEFAULT 0,
    language_code varchar(16) NOT NULL DEFAULT 'en',
    status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED')),
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cl_module_seq ON course_lessons(module_id, sequence_number);

-- 3. Lesson Content Blocks
CREATE TABLE IF NOT EXISTS lesson_content_blocks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
    block_type varchar(32) NOT NULL
        CHECK (block_type IN (
            'TEXT',
            'VIDEO',
            'AUDIO',
            'PDF',
            'DOCUMENT',
            'PRESENTATION',
            'IMAGE',
            'EXTERNAL_LINK',
            'DOWNLOADABLE',
            'INTERACTIVE'
        )),
    title varchar(200) NOT NULL,
    content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    sequence_number integer NOT NULL DEFAULT 1,
    is_required boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lcb_lesson_seq ON lesson_content_blocks(lesson_id, sequence_number);

-- 4. Digital Learning Resources (private object storage metadata)
CREATE TABLE IF NOT EXISTS learning_resources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    resource_name varchar(200) NOT NULL,
    resource_type varchar(32) NOT NULL,
    original_file_name varchar(255) NOT NULL,
    storage_key varchar(512) NOT NULL,
    mime_type varchar(128) NOT NULL,
    file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
    checksum varchar(128),
    language_code varchar(16) NOT NULL DEFAULT 'en',
    description text,
    malware_scan_status varchar(24) NOT NULL DEFAULT 'PENDING'
        CHECK (malware_scan_status IN ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
    resource_status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (resource_status IN ('DRAFT', 'READY', 'ARCHIVED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lr_owner_status ON learning_resources(owner_user_id, resource_status);
CREATE INDEX IF NOT EXISTS idx_lr_institution ON learning_resources(institution_id);

-- 5. Lesson-Resource Links
CREATE TABLE IF NOT EXISTS lesson_resource_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
    resource_id uuid NOT NULL REFERENCES learning_resources(id) ON DELETE RESTRICT,
    display_title varchar(200) NOT NULL,
    sequence_number integer NOT NULL DEFAULT 1,
    access_mode varchar(24) NOT NULL DEFAULT 'ENROLLED_ONLY'
        CHECK (access_mode IN ('FREE_PREVIEW', 'ENROLLED_ONLY', 'DOWNLOADABLE')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (lesson_id, resource_id)
);

-- 6. Content Publication Reviews
CREATE TABLE IF NOT EXISTS content_publication_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content_type varchar(32) NOT NULL,
    content_id uuid NOT NULL,
    submitted_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    review_status varchar(24) NOT NULL DEFAULT 'IN_REVIEW'
        CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'REJECTED')),
    reviewer_comments text,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_cpr_content ON content_publication_reviews(content_type, content_id);

-- 7. Content Access Rules (tenant & preview scoping)
CREATE TABLE IF NOT EXISTS content_access_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content_type varchar(32) NOT NULL,
    content_id uuid NOT NULL,
    access_type varchar(32) NOT NULL
        CHECK (access_type IN ('PUBLIC_PREVIEW', 'ENROLLED_ONLY', 'INSTITUTION_ONLY')),
    institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
    access_configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Content Audit Logs
CREATE TABLE IF NOT EXISTS content_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    content_type varchar(32) NOT NULL,
    content_id uuid NOT NULL,
    action varchar(48) NOT NULL,
    previous_data jsonb,
    new_data jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cal_content ON content_audit_logs(content_type, content_id, created_at DESC);

COMMIT;
