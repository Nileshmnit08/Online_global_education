-- =============================================================================
-- EDU-025: Tutor Registration, Professional Profile & Onboarding
-- Migration: 0018_edu025_tutor_onboarding_verification.sql
-- Depends on: 0017_edu023_notifications_announcements.sql
-- =============================================================================

BEGIN;

-- Extend tutor_profiles from EDU-011
ALTER TABLE tutor_profiles
    ADD COLUMN IF NOT EXISTS professional_display_name varchar(160),
    ADD COLUMN IF NOT EXISTS headline varchar(255),
    ADD COLUMN IF NOT EXISTS country_id uuid,
    ADD COLUMN IF NOT EXISTS city varchar(120),
    ADD COLUMN IF NOT EXISTS timezone varchar(64),
    ADD COLUMN IF NOT EXISTS current_designation varchar(160),
    ADD COLUMN IF NOT EXISTS organisation_name varchar(200),
    ADD COLUMN IF NOT EXISTS profile_photo_reference varchar(512),
    ADD COLUMN IF NOT EXISTS profile_completion_percentage integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS onboarding_status varchar(32) NOT NULL DEFAULT 'NOT_STARTED',
    ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
    ADD COLUMN IF NOT EXISTS verified_at timestamptz;

-- Configurable Tutor Categories
CREATE TABLE IF NOT EXISTS tutor_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_code varchar(64) NOT NULL UNIQUE,
    category_name varchar(120) NOT NULL,
    description text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO tutor_categories (category_code, category_name, description) VALUES
    ('SCHOOL_TEACHER', 'School Teacher', 'Primary and secondary school educator'),
    ('UNIVERSITY_FACULTY', 'University Faculty', 'University professor or lecturer'),
    ('SUBJECT_EXPERT', 'Subject Expert', 'Specialised academic subject tutor'),
    ('VETERINARY_EXPERT', 'Veterinary Expert', 'Veterinary doctor and animal health educator'),
    ('DAIRY_EXPERT', 'Dairy & Livestock Expert', 'Dairy management and livestock specialist'),
    ('INDUSTRY_TRAINER', 'Industry Trainer', 'Industry practitioner and corporate trainer'),
    ('SKILL_TRAINER', 'Skill Trainer', 'Vocational and practical skill instructor'),
    ('OTHER', 'Other Educator', 'Other verified educational specialist')
ON CONFLICT (category_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS tutor_category_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    category_id uuid NOT NULL REFERENCES tutor_categories(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tutor_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_tca_tutor_id ON tutor_category_assignments(tutor_id);

-- Educational Qualifications (compatible with 0001 tutor_qualifications)
CREATE TABLE IF NOT EXISTS tutor_qualifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    title varchar(150),
    issuing_body varchar(150),
    qualification_name varchar(160),
    institution_name varchar(200),
    specialisation varchar(160),
    country_id uuid,
    completion_year integer,
    verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    document_reference varchar(512),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tutor_qualifications
    ADD COLUMN IF NOT EXISTS title varchar(150),
    ADD COLUMN IF NOT EXISTS issuing_body varchar(150),
    ADD COLUMN IF NOT EXISTS qualification_name varchar(160),
    ADD COLUMN IF NOT EXISTS institution_name varchar(200),
    ADD COLUMN IF NOT EXISTS specialisation varchar(160),
    ADD COLUMN IF NOT EXISTS country_id uuid,
    ADD COLUMN IF NOT EXISTS completion_year integer,
    ADD COLUMN IF NOT EXISTS verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS document_reference varchar(512);

ALTER TABLE tutor_qualifications
    ALTER COLUMN title DROP NOT NULL,
    ALTER COLUMN issuing_body DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tq_tutor_id ON tutor_qualifications(tutor_id);

-- Teaching Experience (compatible with 0001 tutor_experience)
CREATE TABLE IF NOT EXISTS tutor_experience (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    organization varchar(150),
    role_title varchar(120),
    organisation_name varchar(200),
    designation varchar(160),
    start_date date NOT NULL,
    end_date date,
    currently_working boolean NOT NULL DEFAULT false,
    description text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tutor_experience
    ADD COLUMN IF NOT EXISTS organization varchar(150),
    ADD COLUMN IF NOT EXISTS role_title varchar(120),
    ADD COLUMN IF NOT EXISTS organisation_name varchar(200),
    ADD COLUMN IF NOT EXISTS designation varchar(160),
    ADD COLUMN IF NOT EXISTS currently_working boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE tutor_experience
    ALTER COLUMN organization DROP NOT NULL,
    ALTER COLUMN role_title DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_te_tutor_id ON tutor_experience(tutor_id);

-- Subject & Course Expertise (linked to Academic Master Data)
CREATE TABLE IF NOT EXISTS tutor_subject_expertise (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    education_pathway_id uuid NOT NULL REFERENCES education_pathways(id) ON DELETE RESTRICT,
    subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    education_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    expertise_description text,
    experience_years integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tse_tutor_id ON tutor_subject_expertise(tutor_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tse_tutor_assignment
    ON tutor_subject_expertise(
        tutor_id,
        education_pathway_id,
        subject_id,
        COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::uuid),
        COALESCE(education_level_id, '00000000-0000-0000-0000-000000000000'::uuid)
    );

-- Teaching Languages
CREATE TABLE IF NOT EXISTS tutor_languages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    language_code varchar(16) NOT NULL,
    proficiency_level varchar(32) NOT NULL DEFAULT 'FLUENT',
    is_primary boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tutor_id, language_code)
);

CREATE INDEX IF NOT EXISTS idx_tl_tutor_id ON tutor_languages(tutor_id);

-- Private Professional Documents
CREATE TABLE IF NOT EXISTS tutor_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    document_type varchar(64) NOT NULL,
    document_name varchar(255) NOT NULL,
    storage_reference varchar(512) NOT NULL,
    mime_type varchar(128),
    file_size integer,
    verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    rejection_reason text,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_td_tutor_id ON tutor_documents(tutor_id);

-- Verification Review History
CREATE TABLE IF NOT EXISTS tutor_verification_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    reviewer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    review_status varchar(48) NOT NULL,
    review_notes text,
    additional_information_requested text,
    reviewed_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tvr_tutor_id ON tutor_verification_reviews(tutor_id, reviewed_at DESC);

COMMIT;
