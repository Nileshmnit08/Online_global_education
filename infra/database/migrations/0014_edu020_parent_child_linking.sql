-- =============================================================================
-- EDU-020: Parent-Child Linking, Guardian Consent & Family Account Management
-- Migration: 0014_edu020_parent_child_linking.sql
-- Depends on: 0013_edu019_student_onboarding_dashboard.sql
-- =============================================================================

BEGIN;

-- Extend parent_profiles with language, timezone, and contact preferences
ALTER TABLE parent_profiles
    ADD COLUMN IF NOT EXISTS preferred_language varchar(16),
    ADD COLUMN IF NOT EXISTS timezone varchar(64),
    ADD COLUMN IF NOT EXISTS contact_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Student-Guardian Relationships (supports multiple children per parent, multiple guardians per student)
CREATE TABLE IF NOT EXISTS student_guardian_relationships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    guardian_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relationship_type varchar(32) NOT NULL DEFAULT 'LEGAL_GUARDIAN',
    is_primary_guardian boolean NOT NULL DEFAULT false,
    access_status varchar(32) NOT NULL DEFAULT 'PENDING_VERIFICATION'
        CHECK (access_status IN (
            'INVITED',
            'PENDING_VERIFICATION',
            'PENDING_CONSENT',
            'ACTIVE',
            'SUSPENDED',
            'REVOKED',
            'EXPIRED'
        )),
    requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    verified_at timestamptz,
    activated_at timestamptz,
    revoked_at timestamptz,
    revoked_by uuid REFERENCES users(id) ON DELETE SET NULL,
    revocation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (student_id <> guardian_user_id)
);

CREATE INDEX IF NOT EXISTS idx_sgr_student_id ON student_guardian_relationships(student_id);
CREATE INDEX IF NOT EXISTS idx_sgr_guardian_user_id ON student_guardian_relationships(guardian_user_id);
CREATE INDEX IF NOT EXISTS idx_sgr_access_status ON student_guardian_relationships(access_status);

-- Prevent duplicate active/pending relationships while preserving REVOKED/EXPIRED history
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_guardian_active
    ON student_guardian_relationships(student_id, guardian_user_id)
    WHERE access_status IN ('INVITED', 'PENDING_VERIFICATION', 'PENDING_CONSENT', 'ACTIVE', 'SUSPENDED');

-- Guardian Invitations (secure hashed single-use expiring tokens)
CREATE TABLE IF NOT EXISTS guardian_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    guardian_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    guardian_email varchar(255),
    guardian_mobile varchar(32),
    relationship_type varchar(32) NOT NULL DEFAULT 'LEGAL_GUARDIAN',
    invitation_token_hash varchar(128) NOT NULL UNIQUE,
    invited_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    invitation_direction varchar(32) NOT NULL DEFAULT 'PARENT_TO_STUDENT'
        CHECK (invitation_direction IN ('PARENT_TO_STUDENT', 'STUDENT_TO_PARENT')),
    invitation_status varchar(32) NOT NULL DEFAULT 'PENDING'
        CHECK (invitation_status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED', 'DECLINED')),
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gi_student_id ON guardian_invitations(student_id);
CREATE INDEX IF NOT EXISTS idx_gi_guardian_user_id ON guardian_invitations(guardian_user_id);
CREATE INDEX IF NOT EXISTS idx_gi_status ON guardian_invitations(invitation_status);
CREATE INDEX IF NOT EXISTS idx_gi_expires_at ON guardian_invitations(expires_at);

-- Versioned, auditable Guardian Consents
CREATE TABLE IF NOT EXISTS guardian_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    guardian_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relationship_id uuid REFERENCES student_guardian_relationships(id) ON DELETE SET NULL,
    consent_type varchar(64) NOT NULL,
    consent_version varchar(32) NOT NULL,
    consent_status varchar(32) NOT NULL DEFAULT 'GRANTED'
        CHECK (consent_status IN ('GRANTED', 'WITHDRAWN', 'EXPIRED')),
    jurisdiction_code varchar(16) NOT NULL DEFAULT 'GLOBAL',
    collected_at timestamptz NOT NULL DEFAULT now(),
    withdrawn_at timestamptz,
    evidence_reference text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gc_student_guardian ON guardian_consents(student_id, guardian_user_id);
CREATE INDEX IF NOT EXISTS idx_gc_relationship_id ON guardian_consents(relationship_id);
CREATE INDEX IF NOT EXISTS idx_gc_status ON guardian_consents(consent_status);

-- Configurable Guardian Access Permissions
CREATE TABLE IF NOT EXISTS guardian_access_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    relationship_id uuid NOT NULL REFERENCES student_guardian_relationships(id) ON DELETE CASCADE,
    permission_code varchar(64) NOT NULL,
    permission_status varchar(32) NOT NULL DEFAULT 'GRANTED'
        CHECK (permission_status IN ('GRANTED', 'REVOKED')),
    granted_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (relationship_id, permission_code)
);

CREATE INDEX IF NOT EXISTS idx_gap_relationship_id ON guardian_access_permissions(relationship_id);

COMMIT;
