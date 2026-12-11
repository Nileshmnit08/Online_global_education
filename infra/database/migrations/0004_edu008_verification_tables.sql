-- =============================================================================
-- EDU-008: Email, Mobile OTP & Account Verification (0004_edu008_verification_tables.sql)
-- Depends on: 0001_initial_schema.sql, 0002_security_auth_tables.sql, 0003_edu007_identity_alignment.sql
-- =============================================================================

BEGIN;

DO $$ BEGIN
    CREATE TYPE verification_type_enum AS ENUM ('EMAIL', 'MOBILE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE verification_channel_enum AS ENUM ('EMAIL', 'SMS');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE delivery_status_enum AS ENUM ('QUEUED', 'SENT', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS user_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    verification_type verification_type_enum NOT NULL,
    destination varchar(255) NOT NULL,
    token_hash varchar(128) NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 5,
    verified_at timestamptz,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_verifications_user_id ON user_verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_user_verifications_type ON user_verifications(verification_type);
CREATE INDEX IF NOT EXISTS idx_user_verifications_expires_at ON user_verifications(expires_at);
CREATE INDEX IF NOT EXISTS idx_user_verifications_destination ON user_verifications(destination);
CREATE INDEX IF NOT EXISTS idx_user_verifications_token_hash ON user_verifications(token_hash);

CREATE TABLE IF NOT EXISTS verification_delivery_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    verification_id uuid NOT NULL REFERENCES user_verifications(id) ON DELETE CASCADE,
    channel verification_channel_enum NOT NULL,
    provider varchar(64) NOT NULL,
    delivery_status delivery_status_enum NOT NULL,
    provider_reference varchar(255),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_delivery_user_id ON verification_delivery_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_verification_delivery_status ON verification_delivery_logs(delivery_status);
CREATE INDEX IF NOT EXISTS idx_verification_delivery_verif_id ON verification_delivery_logs(verification_id);

COMMIT;
