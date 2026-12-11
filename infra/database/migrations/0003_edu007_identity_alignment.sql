-- =============================================================================
-- EDU-007: Identity Schema Alignment & Authentication Events (0003_edu007_identity_alignment.sql)
-- Depends on: 0001_initial_schema.sql, 0002_security_auth_tables.sql
-- =============================================================================

BEGIN;

-- Align users table with normalized_email, normalized_mobile, account_status, mobile_verified_at
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS normalized_email varchar(255),
    ADD COLUMN IF NOT EXISTS mobile_number varchar(32),
    ADD COLUMN IF NOT EXISTS normalized_mobile varchar(32),
    ADD COLUMN IF NOT EXISTS account_status varchar(32) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS mobile_verified_at timestamptz;

UPDATE users
SET normalized_email = lower(trim(email)),
    mobile_number = COALESCE(mobile_number, phone),
    normalized_mobile = regexp_replace(COALESCE(mobile_number, phone), '[^0-9+]', '', 'g'),
    account_status = COALESCE(status, 'ACTIVE')
WHERE normalized_email IS NULL OR normalized_mobile IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_normalized_email
    ON users(normalized_email) WHERE normalized_email IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_normalized_mobile
    ON users(normalized_mobile) WHERE normalized_mobile IS NOT NULL AND deleted_at IS NULL;

-- Align user_roles with assigned_by
ALTER TABLE user_roles
    ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES users(id) ON DELETE SET NULL;

-- Create authentication_events table
CREATE TABLE IF NOT EXISTS authentication_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    event_type varchar(64) NOT NULL,
    ip_address inet,
    device_information jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_events_user ON authentication_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_events_type ON authentication_events(event_type, created_at DESC);

CREATE TRIGGER trg_auth_events_immutable
    BEFORE UPDATE OR DELETE ON authentication_events
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

-- Seed permitted baseline roles
INSERT INTO roles (code, name, description, is_system)
VALUES
    ('STUDENT', 'Student', 'Platform learner account', true),
    ('PARENT', 'Parent', 'Parent or legal guardian account', true),
    ('TUTOR', 'Tutor', 'Independent or platform tutor', true),
    ('TEACHER', 'Teacher', 'Institutional teacher', true),
    ('ACADEMIC_MANAGER', 'Academic Manager', 'Curricula and academic content manager', true),
    ('INSTITUTION_ADMIN', 'Institution Administrator', 'School or organization administrator', true),
    ('FINANCE_ADMIN', 'Finance Administrator', 'Billing, refunds and payout administrator', true),
    ('SUPPORT_AGENT', 'Support Agent', 'Customer support personnel', true),
    ('SUPER_ADMIN', 'Super Administrator', 'Platform super administrator', true)
ON CONFLICT (code) DO NOTHING;

COMMIT;
