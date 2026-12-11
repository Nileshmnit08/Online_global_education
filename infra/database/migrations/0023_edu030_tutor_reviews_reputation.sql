-- =============================================================================
-- EDU-030: Tutor Reviews, Ratings, Reputation & Quality Management
-- Migration: 0023_edu030_tutor_reviews_reputation.sql
-- Depends on: 0022_edu029_tutor_communication_consultations.sql
-- =============================================================================

BEGIN;

-- 1. Verifiable Review Entitlements (linked to completed learning sessions)
CREATE TABLE IF NOT EXISTS tutor_review_entitlements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    completed_session_id uuid NOT NULL,
    eligible_reviewer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    review_source varchar(32) NOT NULL
        CHECK (review_source IN ('ONE_TO_ONE_LESSON', 'GROUP_LESSON', 'CONSULTATION', 'COURSE_ENGAGEMENT')),
    eligibility_status varchar(24) NOT NULL DEFAULT 'ELIGIBLE'
        CHECK (eligibility_status IN ('ELIGIBLE', 'CONSUMED', 'EXPIRED', 'REVOKED')),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (review_source, completed_session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_tre_student_status ON tutor_review_entitlements(student_id, eligibility_status);

-- 2. Tutor Reviews (compatible with pre-existing 0001 tutor_reviews table)
CREATE TABLE IF NOT EXISTS tutor_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    reviewer_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    rating smallint,
    comment text,
    entitlement_id uuid UNIQUE REFERENCES tutor_review_entitlements(id) ON DELETE RESTRICT,
    student_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    submitted_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    overall_rating smallint CHECK (overall_rating BETWEEN 1 AND 5),
    review_title varchar(200),
    review_text text,
    review_language varchar(16) NOT NULL DEFAULT 'en',
    anonymous_public_display boolean NOT NULL DEFAULT false,
    review_status varchar(32) NOT NULL DEFAULT 'PENDING_MODERATION'
        CHECK (review_status IN (
            'DRAFT',
            'SUBMITTED',
            'PENDING_MODERATION',
            'PUBLISHED',
            'REJECTED',
            'HIDDEN',
            'REMOVED'
        )),
    submitted_at timestamptz,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tutor_reviews
    ADD COLUMN IF NOT EXISTS reviewer_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS rating smallint,
    ADD COLUMN IF NOT EXISTS comment text,
    ADD COLUMN IF NOT EXISTS entitlement_id uuid REFERENCES tutor_review_entitlements(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS submitted_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS overall_rating smallint,
    ADD COLUMN IF NOT EXISTS review_title varchar(200),
    ADD COLUMN IF NOT EXISTS review_text text,
    ADD COLUMN IF NOT EXISTS review_language varchar(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS anonymous_public_display boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS review_status varchar(32) NOT NULL DEFAULT 'PENDING_MODERATION',
    ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
    ADD COLUMN IF NOT EXISTS published_at timestamptz;

ALTER TABLE tutor_reviews
    ALTER COLUMN reviewer_user_id DROP NOT NULL,
    ALTER COLUMN rating DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tr_entitlement_id
    ON tutor_reviews(entitlement_id)
    WHERE entitlement_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tr_tutor_status ON tutor_reviews(tutor_id, review_status);

-- 3. Configurable Rating Dimensions
CREATE TABLE IF NOT EXISTS tutor_review_dimensions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id uuid NOT NULL REFERENCES tutor_reviews(id) ON DELETE CASCADE,
    dimension_code varchar(48) NOT NULL,
    rating_value smallint NOT NULL CHECK (rating_value BETWEEN 1 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (review_id, dimension_code)
);

-- 4. Tutor Responses to Reviews (one active public response per review)
CREATE TABLE IF NOT EXISTS tutor_review_responses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id uuid NOT NULL UNIQUE REFERENCES tutor_reviews(id) ON DELETE CASCADE,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    response_text text NOT NULL,
    response_status varchar(24) NOT NULL DEFAULT 'PUBLISHED'
        CHECK (response_status IN ('PUBLISHED', 'HIDDEN', 'REMOVED')),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Review Reports
CREATE TABLE IF NOT EXISTS tutor_review_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id uuid NOT NULL REFERENCES tutor_reviews(id) ON DELETE RESTRICT,
    reported_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    report_category varchar(48) NOT NULL,
    report_description text NOT NULL,
    report_status varchar(24) NOT NULL DEFAULT 'OPEN'
        CHECK (report_status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED')),
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    resolution_notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Tutor Review Disputes
CREATE TABLE IF NOT EXISTS tutor_review_disputes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id uuid NOT NULL REFERENCES tutor_reviews(id) ON DELETE RESTRICT,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    dispute_reason text NOT NULL,
    supporting_evidence_reference varchar(512),
    dispute_status varchar(24) NOT NULL DEFAULT 'OPEN'
        CHECK (dispute_status IN ('OPEN', 'UNDER_REVIEW', 'UPHELD', 'REJECTED')),
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    resolution_notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Derived Reputation Snapshots (rebuildable from published reviews)
CREATE TABLE IF NOT EXISTS tutor_reputation_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL UNIQUE REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    average_rating numeric(4, 2),
    total_published_reviews integer NOT NULL DEFAULT 0,
    rating_distribution jsonb NOT NULL DEFAULT '{}'::jsonb,
    dimension_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    calculated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
