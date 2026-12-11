-- =============================================================================
-- EDU-028: Tutor Profile Publishing, Public Tutor Listing & Discovery Foundation
-- Migration: 0021_edu028_tutor_discovery_publication.sql
-- Depends on: 0020_edu027_tutor_services_pricing.sql
-- =============================================================================

BEGIN;

-- 1. Tutor Public Profile Settings (separates public display & publication from verification)
CREATE TABLE IF NOT EXISTS tutor_public_profile_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL UNIQUE REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    publication_status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (publication_status IN (
            'DRAFT',
            'PENDING_REVIEW',
            'APPROVED',
            'PUBLISHED',
            'UNPUBLISHED',
            'REJECTED',
            'SUSPENDED'
        )),
    public_display_name varchar(160),
    public_biography text,
    show_country boolean NOT NULL DEFAULT true,
    show_city boolean NOT NULL DEFAULT false,
    show_qualifications boolean NOT NULL DEFAULT true,
    show_experience boolean NOT NULL DEFAULT true,
    show_contact_information boolean NOT NULL DEFAULT false,
    seo_slug varchar(160) UNIQUE,
    published_at timestamptz,
    unpublished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tpps_status ON tutor_public_profile_settings(publication_status);

-- 2. Tutor Publication Reviews
CREATE TABLE IF NOT EXISTS tutor_publication_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    submitted_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    review_status varchar(32) NOT NULL,
    review_notes text,
    rejection_reason text,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tpr_tutor_id ON tutor_publication_reviews(tutor_id, submitted_at DESC);

-- 3. Saved / Favourite Tutors
CREATE TABLE IF NOT EXISTS tutor_favourites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (student_id, tutor_id)
);

CREATE INDEX IF NOT EXISTS idx_tf_student_id ON tutor_favourites(student_id);

-- 4. Minimal Search Analytics
CREATE TABLE IF NOT EXISTS tutor_search_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    search_query varchar(200),
    selected_filters jsonb NOT NULL DEFAULT '{}'::jsonb,
    result_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tse_created_at ON tutor_search_events(created_at DESC);

COMMIT;
