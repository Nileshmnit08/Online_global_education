-- =============================================================================
-- EDU-009: Password Reset & Account Recovery (0005_edu009_password_recovery.sql)
-- Depends on: 0001_initial_schema.sql .. 0004_edu008_verification_tables.sql
-- =============================================================================

BEGIN;

DO $$ BEGIN
    CREATE TYPE recovery_method_enum AS ENUM ('EMAIL', 'MOBILE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_changed_at timestamptz,
    ADD COLUMN IF NOT EXISTS security_version integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS password_reset_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recovery_method recovery_method_enum NOT NULL,
    destination varchar(255) NOT NULL,
    token_hash varchar(128) NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 5,
    consumed_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pwd_reset_user_id ON password_reset_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pwd_reset_token_hash ON password_reset_requests(token_hash);
CREATE INDEX IF NOT EXISTS idx_pwd_reset_expires_at ON password_reset_requests(expires_at);

CREATE TABLE IF NOT EXISTS password_security_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type varchar(64) NOT NULL,
    ip_address inet,
    user_agent text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pwd_sec_events_user ON password_security_events(user_id, created_at DESC);

CREATE TRIGGER trg_pwd_security_events_immutable
    BEFORE UPDATE OR DELETE ON password_security_events
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

COMMIT;
