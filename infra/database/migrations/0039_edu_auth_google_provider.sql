-- EDU-AUTH-GOOGLE-002: Additive schema update for authentication_providers (Google OAuth 2.0 + PKCE)
-- Forward-only, backward-compatible with 0001_initial_schema.sql.
-- Rollback:
--   DROP INDEX IF EXISTS idx_authentication_providers_user_id;
--   DROP INDEX IF EXISTS uq_authentication_providers_user_provider;
--   ALTER TABLE authentication_providers DROP COLUMN IF EXISTS email_verified, DROP COLUMN IF EXISTS provider_email;

ALTER TABLE authentication_providers
  ADD COLUMN IF NOT EXISTS provider_email varchar(255),
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_authentication_providers_user_provider
  ON authentication_providers (user_id, provider_code);

CREATE INDEX IF NOT EXISTS idx_authentication_providers_user_id
  ON authentication_providers (user_id);
