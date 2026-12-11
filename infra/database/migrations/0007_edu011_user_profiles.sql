-- =============================================================================
-- EDU-011: Unified User Profile & Account Management (0007_edu011_user_profiles.sql)
-- Depends on: 0001_initial_schema.sql .. 0006_edu010_rbac_permissions.sql
-- =============================================================================

BEGIN;

-- Extend user_profiles with EDU-011 common profile fields
ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS middle_name varchar(100),
    ADD COLUMN IF NOT EXISTS gender varchar(32),
    ADD COLUMN IF NOT EXISTS profile_photo_id uuid,
    ADD COLUMN IF NOT EXISTS country_code varchar(8),
    ADD COLUMN IF NOT EXISTS state varchar(120),
    ADD COLUMN IF NOT EXISTS city varchar(120),
    ADD COLUMN IF NOT EXISTS preferred_language varchar(16),
    ADD COLUMN IF NOT EXISTS timezone varchar(64),
    ADD COLUMN IF NOT EXISTS bio text;

-- Role-specific profile tables (aligned with EDU-011 Section 3)
CREATE TABLE IF NOT EXISTS student_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    student_code varchar(64) NOT NULL UNIQUE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    academic_status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS parent_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    guardian_status varchar(32) NOT NULL DEFAULT 'PENDING',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tutor_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    professional_bio text,
    experience_years integer NOT NULL DEFAULT 0,
    verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    profile_status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    designation varchar(120),
    employment_status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    department varchar(120),
    designation varchar(120),
    organisation_id uuid,
    administrative_scope varchar(64) NOT NULL DEFAULT 'PLATFORM',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    language varchar(16) NOT NULL DEFAULT 'en',
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    date_format varchar(32) NOT NULL DEFAULT 'YYYY-MM-DD',
    notification_email boolean NOT NULL DEFAULT true,
    notification_push boolean NOT NULL DEFAULT true,
    notification_sms boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_type varchar(64) NOT NULL,
    file_id uuid NOT NULL,
    storage_key text NOT NULL,
    mime_type varchar(128) NOT NULL,
    size_bytes bigint NOT NULL,
    verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    verified_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_user_documents_user ON user_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_student_profiles_institution ON student_profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_teacher_profiles_institution ON teacher_profiles(institution_id);

COMMIT;
