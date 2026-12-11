-- =============================================================================
-- EDU-003: Initial PostgreSQL Schema Migration (0001_initial_schema.sql)
-- Target Engine: PostgreSQL 16+
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Shared Trigger Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only and cannot be modified or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- DOMAIN B: GEOGRAPHY AND CONFIGURATION (created early for FK references)
-- =============================================================================
CREATE TABLE currencies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    iso_code char(3) NOT NULL UNIQUE,
    name varchar(64) NOT NULL,
    symbol varchar(8) NOT NULL,
    minor_unit_digits smallint NOT NULL DEFAULT 2,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE languages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    iso_code varchar(16) NOT NULL UNIQUE,
    name varchar(64) NOT NULL,
    is_rtl boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE time_zones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    iana_name varchar(64) NOT NULL UNIQUE,
    utc_offset_minutes integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE countries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    iso_code_2 char(2) NOT NULL UNIQUE,
    iso_code_3 char(3) NOT NULL UNIQUE,
    name varchar(120) NOT NULL,
    phone_code varchar(10) NOT NULL,
    digital_consent_age smallint NOT NULL DEFAULT 18,
    default_currency_id uuid REFERENCES currencies(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE regions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    country_id uuid NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
    code varchar(32) NOT NULL,
    name varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (country_id, code)
);

CREATE TABLE system_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_type varchar(32) NOT NULL DEFAULT 'GLOBAL',
    scope_id uuid,
    setting_key varchar(128) NOT NULL,
    setting_value jsonb NOT NULL,
    is_encrypted boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (scope_type, scope_id, setting_key)
);

-- =============================================================================
-- DOMAIN A: IDENTITY AND ACCESS MANAGEMENT
-- =============================================================================
CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(255),
    phone varchar(32),
    password_hash text,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    email_verified_at timestamptz,
    phone_verified_at timestamptz,
    last_login_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_users_email_active ON users(lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX uq_users_phone_active ON users(phone) WHERE phone IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE user_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    first_name varchar(100) NOT NULL,
    last_name varchar(100),
    display_name varchar(150),
    date_of_birth date,
    avatar_url text,
    country_id uuid REFERENCES countries(id),
    language_id uuid REFERENCES languages(id),
    time_zone_id uuid REFERENCES time_zones(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(64) NOT NULL UNIQUE,
    name varchar(100) NOT NULL,
    description text,
    is_system boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(128) NOT NULL UNIQUE,
    resource varchar(64) NOT NULL,
    action varchar(32) NOT NULL,
    description text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE role_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (role_id, permission_id)
);

CREATE TABLE user_devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_fingerprint varchar(255) NOT NULL,
    platform varchar(32) NOT NULL,
    push_token text,
    last_seen_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, device_fingerprint)
);

CREATE TABLE user_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id uuid REFERENCES user_devices(id) ON DELETE SET NULL,
    refresh_token_hash text NOT NULL,
    ip_address inet,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE authentication_providers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider_code varchar(32) NOT NULL,
    provider_subject varchar(255) NOT NULL,
    linked_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider_code, provider_subject)
);

-- =============================================================================
-- DOMAIN C: INSTITUTIONAL MANAGEMENT
-- =============================================================================
CREATE TABLE institutions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(200) NOT NULL,
    code varchar(64) NOT NULL UNIQUE,
    institution_type varchar(32) NOT NULL,
    country_id uuid NOT NULL REFERENCES countries(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE institution_branches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    name varchar(150) NOT NULL,
    region_id uuid REFERENCES regions(id),
    time_zone_id uuid REFERENCES time_zones(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE institution_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    setting_key varchar(128) NOT NULL,
    setting_value jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, setting_key)
);

CREATE TABLE institution_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    code varchar(64) NOT NULL,
    name varchar(100) NOT NULL,
    permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, code)
);

CREATE TABLE institution_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    branch_id uuid REFERENCES institution_branches(id) ON DELETE SET NULL,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_role_id uuid NOT NULL REFERENCES institution_roles(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, user_id)
);

CREATE TABLE user_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    assigned_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_user_roles_scope ON user_roles(user_id, role_id, COALESCE(institution_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    action varchar(128) NOT NULL,
    entity_type varchar(64) NOT NULL,
    entity_id uuid,
    before_state jsonb,
    after_state jsonb,
    ip_address inet,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

-- =============================================================================
-- DOMAIN D: ACADEMIC MANAGEMENT
-- =============================================================================
CREATE TABLE education_verticals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(32) NOT NULL UNIQUE,
    name varchar(100) NOT NULL,
    taxonomy_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE education_systems (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vertical_id uuid NOT NULL REFERENCES education_verticals(id),
    country_id uuid REFERENCES countries(id),
    code varchar(64) NOT NULL UNIQUE,
    name varchar(150) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE curricula (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    education_system_id uuid NOT NULL REFERENCES education_systems(id),
    code varchar(64) NOT NULL,
    name varchar(150) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (education_system_id, code)
);

CREATE TABLE curriculum_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    version_label varchar(32) NOT NULL,
    effective_from date,
    effective_to date,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (curriculum_id, version_label)
);

CREATE TABLE education_levels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_version_id uuid NOT NULL REFERENCES curriculum_versions(id) ON DELETE CASCADE,
    code varchar(64) NOT NULL,
    name varchar(120) NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (curriculum_version_id, code)
);

CREATE TABLE grades (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    education_level_id uuid NOT NULL UNIQUE REFERENCES education_levels(id) ON DELETE CASCADE,
    label varchar(64) NOT NULL,
    typical_age_min smallint,
    typical_age_max smallint,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subject_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vertical_id uuid NOT NULL REFERENCES education_verticals(id),
    code varchar(64) NOT NULL UNIQUE,
    name varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id uuid NOT NULL REFERENCES subject_categories(id),
    code varchar(64) NOT NULL UNIQUE,
    name varchar(150) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE curriculum_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_version_id uuid NOT NULL REFERENCES curriculum_versions(id) ON DELETE CASCADE,
    education_level_id uuid NOT NULL REFERENCES education_levels(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id),
    is_mandatory boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (curriculum_version_id, education_level_id, subject_id)
);

CREATE TABLE chapters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_subject_id uuid NOT NULL REFERENCES curriculum_subjects(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE topics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chapter_id uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    difficulty_level varchar(32) NOT NULL DEFAULT 'INTERMEDIATE',
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subtopics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_objectives (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    subtopic_id uuid REFERENCES subtopics(id) ON DELETE SET NULL,
    code varchar(64) NOT NULL,
    statement text NOT NULL,
    bloom_level varchar(32),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE academic_prerequisites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    prerequisite_topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    strength varchar(32) NOT NULL DEFAULT 'REQUIRED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (topic_id, prerequisite_topic_id),
    CHECK (topic_id <> prerequisite_topic_id)
);

-- =============================================================================
-- DOMAIN E & F: STUDENT & PARENT MANAGEMENT
-- =============================================================================
CREATE TABLE students (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    student_code varchar(64) NOT NULL UNIQUE,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_academic_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    education_vertical_id uuid NOT NULL REFERENCES education_verticals(id),
    curriculum_version_id uuid NOT NULL REFERENCES curriculum_versions(id),
    education_level_id uuid NOT NULL REFERENCES education_levels(id),
    is_primary boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    curriculum_version_id uuid NOT NULL REFERENCES curriculum_versions(id),
    education_level_id uuid NOT NULL REFERENCES education_levels(id),
    academic_year varchar(16) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_goals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    target_date date,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
    daily_study_minutes integer NOT NULL DEFAULT 60,
    accessibility_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_learning_progress (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    mastery_score numeric(5,2) NOT NULL DEFAULT 0.00,
    status varchar(32) NOT NULL DEFAULT 'NOT_STARTED',
    last_studied_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, topic_id)
);

CREATE TABLE parents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    occupation varchar(120),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE parent_student_relationships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id uuid NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    relationship_type varchar(32) NOT NULL DEFAULT 'GUARDIAN',
    is_primary_guardian boolean NOT NULL DEFAULT false,
    can_approve_consent boolean NOT NULL DEFAULT true,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (parent_id, student_id)
);

CREATE TABLE parent_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id uuid NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    consent_type varchar(64) NOT NULL,
    verification_method varchar(64) NOT NULL,
    granted_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    evidence_ref text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE parent_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id uuid NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    notification_type varchar(64) NOT NULL,
    payload jsonb NOT NULL,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN J: CONTENT MANAGEMENT (placed before Tutor/Course for asset FKs)
-- =============================================================================
CREATE TABLE content_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(64) NOT NULL UNIQUE,
    name varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE content_assets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id uuid NOT NULL REFERENCES content_categories(id),
    owner_user_id uuid NOT NULL REFERENCES users(id),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    storage_bucket varchar(128) NOT NULL,
    object_key text NOT NULL,
    mime_type varchar(128) NOT NULL,
    size_bytes bigint NOT NULL,
    checksum_sha256 char(64),
    status varchar(32) NOT NULL DEFAULT 'READY',
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE content_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content_asset_id uuid NOT NULL REFERENCES content_assets(id) ON DELETE CASCADE,
    version_number integer NOT NULL,
    object_key text NOT NULL,
    is_current boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (content_asset_id, version_number)
);

CREATE TABLE content_access_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content_asset_id uuid NOT NULL REFERENCES content_assets(id) ON DELETE CASCADE,
    principal_type varchar(32) NOT NULL,
    principal_id uuid NOT NULL,
    access_level varchar(32) NOT NULL DEFAULT 'READ',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE content_translations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content_asset_id uuid NOT NULL REFERENCES content_assets(id) ON DELETE CASCADE,
    language_id uuid NOT NULL REFERENCES languages(id),
    title varchar(200) NOT NULL,
    subtitle_object_key text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (content_asset_id, language_id)
);

-- =============================================================================
-- DOMAIN G: TUTOR MANAGEMENT
-- =============================================================================
CREATE TABLE tutors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    headline varchar(200),
    bio text,
    hourly_rate_minor bigint NOT NULL DEFAULT 0,
    currency_id uuid REFERENCES currencies(id),
    verification_status varchar(32) NOT NULL DEFAULT 'PENDING',
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_qualifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    title varchar(150) NOT NULL,
    issuing_body varchar(150) NOT NULL,
    year_awarded smallint,
    document_asset_id uuid REFERENCES content_assets(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_experience (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    organization varchar(150) NOT NULL,
    role_title varchar(120) NOT NULL,
    start_date date NOT NULL,
    end_date date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id),
    education_level_id uuid REFERENCES education_levels(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tutor_id, subject_id, education_level_id)
);

CREATE TABLE tutor_availability (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time_utc time NOT NULL,
    end_time_utc time NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    verification_type varchar(64) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    reviewed_by uuid REFERENCES users(id),
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    reviewer_user_id uuid NOT NULL REFERENCES users(id),
    rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_payout_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
    currency_id uuid NOT NULL REFERENCES currencies(id),
    payout_method varchar(32) NOT NULL,
    provider_account_ref varchar(255) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN H: COURSE AND LEARNING MANAGEMENT
-- =============================================================================
CREATE TABLE course_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vertical_id uuid NOT NULL REFERENCES education_verticals(id),
    name varchar(120) NOT NULL,
    slug varchar(120) NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE courses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    tutor_id uuid REFERENCES tutors(id) ON DELETE SET NULL,
    category_id uuid NOT NULL REFERENCES course_categories(id),
    title varchar(200) NOT NULL,
    slug varchar(200) NOT NULL UNIQUE,
    delivery_mode varchar(32) NOT NULL DEFAULT 'HYBRID',
    price_minor bigint NOT NULL DEFAULT 0,
    currency_id uuid REFERENCES currencies(id),
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (course_id, subject_id)
);

CREATE TABLE course_curricula (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    curriculum_version_id uuid NOT NULL REFERENCES curriculum_versions(id),
    education_level_id uuid REFERENCES education_levels(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_modules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title varchar(200) NOT NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lessons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_module_id uuid NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
    topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    lesson_type varchar(32) NOT NULL DEFAULT 'VIDEO',
    duration_seconds integer NOT NULL DEFAULT 0,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lesson_resources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    content_asset_id uuid NOT NULL REFERENCES content_assets(id),
    resource_role varchar(32) NOT NULL DEFAULT 'PRIMARY',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_paths (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title varchar(200) NOT NULL,
    education_level_id uuid REFERENCES education_levels(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_path_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    learning_path_id uuid NOT NULL REFERENCES learning_paths(id) ON DELETE CASCADE,
    course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
    topic_id uuid REFERENCES topics(id) ON DELETE CASCADE,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    enrollment_source varchar(32) NOT NULL DEFAULT 'PURCHASE',
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    enrolled_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, course_id)
);

CREATE TABLE lesson_progress (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_enrollment_id uuid NOT NULL REFERENCES course_enrollments(id) ON DELETE CASCADE,
    lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    completion_pct numeric(5,2) NOT NULL DEFAULT 0.00,
    status varchar(32) NOT NULL DEFAULT 'NOT_STARTED',
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (course_enrollment_id, lesson_id)
);

-- =============================================================================
-- DOMAIN I: LIVE CLASSES
-- =============================================================================
CREATE TABLE live_class_schedules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    tutor_id uuid NOT NULL REFERENCES tutors(id),
    recurrence_rule text NOT NULL,
    time_zone_id uuid NOT NULL REFERENCES time_zones(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_classes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_id uuid REFERENCES live_class_schedules(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    tutor_id uuid NOT NULL REFERENCES tutors(id),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    scheduled_start_at timestamptz NOT NULL,
    scheduled_end_at timestamptz NOT NULL,
    provider_code varchar(32) NOT NULL,
    provider_room_id varchar(255),
    status varchar(32) NOT NULL DEFAULT 'SCHEDULED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_class_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    live_class_id uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id),
    participant_role varchar(32) NOT NULL DEFAULT 'ATTENDEE',
    status varchar(32) NOT NULL DEFAULT 'INVITED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (live_class_id, user_id)
);

CREATE TABLE live_class_attendance (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    live_class_id uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id),
    joined_at timestamptz NOT NULL,
    left_at timestamptz,
    duration_seconds integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_class_recordings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    live_class_id uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    content_asset_id uuid NOT NULL REFERENCES content_assets(id),
    duration_seconds integer NOT NULL DEFAULT 0,
    status varchar(32) NOT NULL DEFAULT 'PROCESSING',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_class_resources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    live_class_id uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    content_asset_id uuid NOT NULL REFERENCES content_assets(id),
    resource_type varchar(32) NOT NULL DEFAULT 'WHITEBOARD',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN L: QUESTION BANK AND EXAMINATION (before Assignments for FK)
-- =============================================================================
CREATE TABLE question_banks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    subject_id uuid NOT NULL REFERENCES subjects(id),
    name varchar(200) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_bank_id uuid NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
    topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
    learning_objective_id uuid REFERENCES learning_objectives(id) ON DELETE SET NULL,
    question_type varchar(32) NOT NULL,
    difficulty_level varchar(32) NOT NULL DEFAULT 'INTERMEDIATE',
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE question_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    version_number integer NOT NULL,
    stem text NOT NULL,
    explanation text,
    is_current boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (question_id, version_number)
);

CREATE TABLE question_options (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_version_id uuid NOT NULL REFERENCES question_versions(id) ON DELETE CASCADE,
    option_label varchar(16) NOT NULL,
    option_text text NOT NULL,
    is_correct boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE question_tags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    tag_key varchar(64) NOT NULL,
    tag_value varchar(128) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE examinations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    duration_minutes integer NOT NULL,
    total_marks numeric(7,2) NOT NULL,
    passing_marks numeric(7,2) NOT NULL,
    starts_at timestamptz,
    ends_at timestamptz,
    status varchar(32) NOT NULL DEFAULT 'DRAFT',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE examination_sections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    examination_id uuid NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
    title varchar(150) NOT NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE examination_questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    examination_section_id uuid NOT NULL REFERENCES examination_sections(id) ON DELETE CASCADE,
    question_version_id uuid NOT NULL REFERENCES question_versions(id),
    marks numeric(6,2) NOT NULL,
    negative_marks numeric(6,2) NOT NULL DEFAULT 0.00,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE examination_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    examination_id uuid NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    attempt_number integer NOT NULL DEFAULT 1,
    started_at timestamptz NOT NULL DEFAULT now(),
    submitted_at timestamptz,
    status varchar(32) NOT NULL DEFAULT 'IN_PROGRESS',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (examination_id, student_id, attempt_number)
);

CREATE TABLE examination_responses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL REFERENCES examination_attempts(id) ON DELETE CASCADE,
    examination_question_id uuid NOT NULL REFERENCES examination_questions(id),
    response_payload jsonb NOT NULL,
    is_correct boolean,
    marks_awarded numeric(6,2),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (attempt_id, examination_question_id)
);

CREATE TABLE examination_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL UNIQUE REFERENCES examination_attempts(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    total_score numeric(7,2) NOT NULL,
    percentage numeric(5,2) NOT NULL,
    passed boolean NOT NULL,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN K: ASSIGNMENT MANAGEMENT
-- =============================================================================
CREATE TABLE assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    lesson_id uuid REFERENCES lessons(id) ON DELETE SET NULL,
    tutor_id uuid NOT NULL REFERENCES tutors(id),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    max_score numeric(7,2) NOT NULL DEFAULT 100.00,
    due_at timestamptz,
    status varchar(32) NOT NULL DEFAULT 'PUBLISHED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assignment_questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    question_id uuid REFERENCES questions(id) ON DELETE SET NULL,
    prompt_text text NOT NULL,
    max_score numeric(7,2) NOT NULL,
    sequence_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assignment_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    status varchar(32) NOT NULL DEFAULT 'SUBMITTED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (assignment_id, student_id)
);

CREATE TABLE submission_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id uuid NOT NULL REFERENCES assignment_submissions(id) ON DELETE CASCADE,
    content_asset_id uuid NOT NULL REFERENCES content_assets(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assignment_evaluations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id uuid NOT NULL UNIQUE REFERENCES assignment_submissions(id) ON DELETE CASCADE,
    evaluator_user_id uuid NOT NULL REFERENCES users(id),
    score numeric(7,2) NOT NULL,
    rubric_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
    evaluated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id uuid NOT NULL REFERENCES assignment_evaluations(id) ON DELETE CASCADE,
    tutor_id uuid NOT NULL REFERENCES tutors(id),
    feedback_text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN M: ASSESSMENT AND PROGRESS
-- =============================================================================
CREATE TABLE assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    title varchar(200) NOT NULL,
    assessment_type varchar(32) NOT NULL DEFAULT 'FORMATIVE',
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assessment_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    status varchar(32) NOT NULL DEFAULT 'IN_PROGRESS',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assessment_scores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL UNIQUE REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    score numeric(7,2) NOT NULL,
    max_score numeric(7,2) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_outcomes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    learning_objective_id uuid NOT NULL REFERENCES learning_objectives(id) ON DELETE CASCADE,
    attainment_level varchar(32) NOT NULL,
    measured_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, learning_objective_id)
);

CREATE TABLE student_skill_progress (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES subjects(id),
    skill_code varchar(64) NOT NULL,
    proficiency_score numeric(5,2) NOT NULL DEFAULT 0.00,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, subject_id, skill_code)
);

CREATE TABLE performance_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    report_period varchar(32) NOT NULL,
    summary_metrics jsonb NOT NULL,
    generated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN N: FINANCE
-- =============================================================================
CREATE TABLE products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_type varchar(32) NOT NULL,
    reference_id uuid,
    name varchar(200) NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pricing_plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    country_id uuid REFERENCES countries(id),
    currency_id uuid NOT NULL REFERENCES currencies(id),
    amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
    billing_interval varchar(32) NOT NULL DEFAULT 'ONE_TIME',
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE discount_coupons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(64) NOT NULL UNIQUE,
    discount_type varchar(16) NOT NULL,
    discount_value bigint NOT NULL CHECK (discount_value > 0),
    currency_id uuid REFERENCES currencies(id),
    valid_from timestamptz,
    valid_to timestamptz,
    max_redemptions integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    pricing_plan_id uuid NOT NULL REFERENCES pricing_plans(id),
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    current_period_start timestamptz NOT NULL,
    current_period_end timestamptz NOT NULL,
    cancelled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscription_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES products(id),
    quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number varchar(64) NOT NULL UNIQUE,
    user_id uuid NOT NULL REFERENCES users(id),
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    currency_id uuid NOT NULL REFERENCES currencies(id),
    subtotal_minor bigint NOT NULL,
    tax_minor bigint NOT NULL DEFAULT 0,
    total_minor bigint NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'ISSUED',
    issued_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id uuid NOT NULL REFERENCES invoices(id),
    user_id uuid NOT NULL REFERENCES users(id),
    idempotency_key varchar(128) NOT NULL UNIQUE,
    provider_code varchar(32) NOT NULL,
    currency_id uuid NOT NULL REFERENCES currencies(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payment_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid NOT NULL REFERENCES payments(id),
    provider_transaction_id varchar(255) NOT NULL,
    transaction_type varchar(32) NOT NULL,
    amount_minor bigint NOT NULL,
    status varchar(32) NOT NULL,
    raw_status_code varchar(64),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid NOT NULL REFERENCES payments(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    reason text,
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    processed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payment_webhook_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_code varchar(32) NOT NULL,
    provider_event_id varchar(255) NOT NULL,
    event_type varchar(128) NOT NULL,
    payload jsonb NOT NULL,
    processed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider_code, provider_event_id)
);

CREATE TABLE tutor_payouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutors(id),
    payout_profile_id uuid NOT NULL REFERENCES tutor_payout_profiles(id),
    currency_id uuid NOT NULL REFERENCES currencies(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    settled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE financial_ledger_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id uuid REFERENCES invoices(id),
    payment_id uuid REFERENCES payments(id),
    account_code varchar(64) NOT NULL,
    entry_type varchar(16) NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
    currency_id uuid NOT NULL REFERENCES currencies(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN O: AI LEARNING
-- =============================================================================
CREATE TABLE ai_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_type varchar(32) NOT NULL,
    topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
    status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ai_session_id uuid NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
    sender_role varchar(16) NOT NULL,
    content_redacted text NOT NULL,
    pii_redacted boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ai_session_id uuid NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
    provider_code varchar(32) NOT NULL,
    model_name varchar(64) NOT NULL,
    latency_ms integer,
    status varchar(32) NOT NULL DEFAULT 'COMPLETED',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_usage_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ai_request_id uuid NOT NULL REFERENCES ai_requests(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    input_tokens integer NOT NULL DEFAULT 0,
    output_tokens integer NOT NULL DEFAULT 0,
    estimated_cost_micros bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ai_message_id uuid NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_recommendations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
    recommendation_type varchar(32) NOT NULL,
    rationale text NOT NULL,
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_generated_questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id uuid NOT NULL REFERENCES topics(id),
    question_id uuid REFERENCES questions(id) ON DELETE SET NULL,
    draft_payload jsonb NOT NULL,
    review_status varchar(32) NOT NULL DEFAULT 'PENDING_REVIEW',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_answer_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ai_request_id uuid NOT NULL REFERENCES ai_requests(id) ON DELETE CASCADE,
    verifier_type varchar(32) NOT NULL,
    is_verified boolean NOT NULL,
    verification_details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- DOMAIN P: NOTIFICATIONS AND SUPPORT
-- =============================================================================
CREATE TABLE notification_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(64) NOT NULL,
    channel varchar(16) NOT NULL,
    language_id uuid NOT NULL REFERENCES languages(id),
    subject_template text,
    body_template text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (code, channel, language_id)
);

CREATE TABLE notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_code varchar(64) NOT NULL,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel varchar(16) NOT NULL,
    category varchar(32) NOT NULL,
    is_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, channel, category)
);

CREATE TABLE notification_delivery_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id uuid NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    channel varchar(16) NOT NULL,
    provider_code varchar(32) NOT NULL,
    status varchar(32) NOT NULL,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    category varchar(64) NOT NULL,
    priority varchar(16) NOT NULL DEFAULT 'MEDIUM',
    status varchar(32) NOT NULL DEFAULT 'OPEN',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    sender_user_id uuid NOT NULL REFERENCES users(id),
    message_body text NOT NULL,
    is_internal_note boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- IMMUTABILITY TRIGGERS & TENANT ROW-LEVEL SECURITY (RLS)
-- =============================================================================
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

CREATE TRIGGER trg_payment_transactions_immutable
    BEFORE UPDATE OR DELETE ON payment_transactions
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

CREATE TRIGGER trg_financial_ledger_immutable
    BEFORE UPDATE OR DELETE ON financial_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

-- Tenant-scoped RLS policies (activated when app.current_institution_id is set)
ALTER TABLE student_academic_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessment_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE performance_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_student_academic_profiles ON student_academic_profiles
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_course_enrollments ON course_enrollments
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_live_classes ON live_classes
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_assignments ON assignments
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_examinations ON examinations
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_assessment_scores ON assessment_scores
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

CREATE POLICY tenant_isolation_performance_reports ON performance_reports
    USING (current_setting('app.bypass_rls', true) = 'true' OR institution_id IS NULL OR institution_id = NULLIF(current_setting('app.current_institution_id', true), '')::uuid);

-- =============================================================================
-- PERFORMANCE INDEXES
-- =============================================================================
CREATE INDEX idx_user_roles_user ON user_roles(user_id);
CREATE INDEX idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX idx_student_enrollments_student ON student_enrollments(student_id);
CREATE INDEX idx_parent_student_parent ON parent_student_relationships(parent_id);
CREATE INDEX idx_parent_student_student ON parent_student_relationships(student_id);
CREATE INDEX idx_course_enrollments_student ON course_enrollments(student_id);
CREATE INDEX idx_course_enrollments_institution ON course_enrollments(institution_id, status);
CREATE INDEX idx_live_classes_schedule ON live_classes(tutor_id, scheduled_start_at);
CREATE INDEX idx_questions_bank_topic ON questions(question_bank_id, topic_id);
CREATE INDEX idx_exam_attempts_student ON examination_attempts(examination_id, student_id);
CREATE INDEX idx_payments_user_status ON payments(user_id, status);
CREATE INDEX idx_ledger_invoice ON financial_ledger_entries(invoice_id);
CREATE INDEX idx_ai_usage_user ON ai_usage_records(user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, read_at) WHERE read_at IS NULL;

COMMIT;
