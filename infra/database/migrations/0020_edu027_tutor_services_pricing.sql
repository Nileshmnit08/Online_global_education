-- =============================================================================
-- EDU-027: Tutor Teaching Preferences, Session Types, Pricing & Service Configuration
-- Migration: 0020_edu027_tutor_services_pricing.sql
-- Depends on: 0019_edu026_tutor_availability_scheduling.sql
-- =============================================================================

BEGIN;

-- 1. Tutor Services
CREATE TABLE IF NOT EXISTS tutor_services (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    service_title varchar(200) NOT NULL,
    service_description text,
    service_type varchar(32) NOT NULL
        CHECK (service_type IN (
            'ONE_TO_ONE',
            'GROUP_SESSION',
            'SMALL_GROUP',
            'COURSE_BASED',
            'DOUBT_SOLVING',
            'EXAM_PREPARATION',
            'WORKSHOP',
            'CONSULTATION'
        )),
    teaching_format varchar(24) NOT NULL DEFAULT 'LIVE_ONLINE'
        CHECK (teaching_format IN ('LIVE_ONLINE', 'RECORDED', 'HYBRID', 'ASYNCHRONOUS')),
    academic_pathway_id uuid NOT NULL REFERENCES education_pathways(id) ON DELETE RESTRICT,
    subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    education_level_id uuid REFERENCES education_levels(id) ON DELETE SET NULL,
    service_status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (service_status IN ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED')),
    publication_status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (publication_status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ts_tutor_status ON tutor_services(tutor_id, service_status, publication_status);

-- 2. Service Durations
CREATE TABLE IF NOT EXISTS tutor_service_durations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES tutor_services(id) ON DELETE CASCADE,
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    is_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (service_id, duration_minutes)
);

-- 3. Service Languages
CREATE TABLE IF NOT EXISTS tutor_service_languages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES tutor_services(id) ON DELETE CASCADE,
    language_code varchar(16) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (service_id, language_code)
);

-- 4. Service Capacity
CREATE TABLE IF NOT EXISTS tutor_service_capacity (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL UNIQUE REFERENCES tutor_services(id) ON DELETE CASCADE,
    minimum_students integer NOT NULL DEFAULT 1 CHECK (minimum_students >= 1),
    maximum_students integer NOT NULL DEFAULT 1 CHECK (maximum_students >= minimum_students),
    recommended_students integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Versioned Service Pricing (integer minor units to prevent floating-point drift)
CREATE TABLE IF NOT EXISTS tutor_service_pricing (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES tutor_services(id) ON DELETE CASCADE,
    pricing_model varchar(24) NOT NULL
        CHECK (pricing_model IN ('PER_SESSION', 'PER_STUDENT', 'PACKAGE', 'COURSE_FEE')),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    currency_code varchar(8) NOT NULL,
    price_per_student_minor bigint,
    effective_from timestamptz NOT NULL DEFAULT now(),
    effective_until timestamptz,
    pricing_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (pricing_status IN ('ACTIVE', 'SUPERSEDED', 'INACTIVE')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tsp_service_status ON tutor_service_pricing(service_id, pricing_status);

-- 6. Service Packages
CREATE TABLE IF NOT EXISTS tutor_service_packages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES tutor_services(id) ON DELETE CASCADE,
    package_name varchar(160) NOT NULL,
    session_count integer NOT NULL CHECK (session_count >= 1),
    total_duration_minutes integer NOT NULL CHECK (total_duration_minutes > 0),
    package_price_minor bigint NOT NULL CHECK (package_price_minor > 0),
    currency_code varchar(8) NOT NULL,
    validity_days integer NOT NULL DEFAULT 90 CHECK (validity_days >= 1),
    package_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (package_status IN ('ACTIVE', 'INACTIVE')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Service Policies
CREATE TABLE IF NOT EXISTS tutor_service_policies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL UNIQUE REFERENCES tutor_services(id) ON DELETE CASCADE,
    cancellation_policy_code varchar(64) NOT NULL DEFAULT 'STANDARD_24H',
    rescheduling_policy_code varchar(64) NOT NULL DEFAULT 'STANDARD_12H',
    no_show_policy_code varchar(64) NOT NULL DEFAULT 'PLATFORM_STANDARD',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Service Publication Reviews
CREATE TABLE IF NOT EXISTS tutor_service_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES tutor_services(id) ON DELETE CASCADE,
    reviewer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    review_status varchar(32) NOT NULL,
    review_notes text,
    reviewed_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tsr_service_id ON tutor_service_reviews(service_id, reviewed_at DESC);

COMMIT;
