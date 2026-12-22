# 05 – User preferences data design (proposal only; NO migration run)
Reuse `user_preferences` (one row per user). Proposed additive migration `00xx_user_display_preferences.sql` (nullable-safe, defaulted, forward-only):
```sql
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS theme varchar(16) NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS font_scale varchar(8) NOT NULL DEFAULT 'md',
  ADD COLUMN IF NOT EXISTS density varchar(12) NOT NULL DEFAULT 'comfortable',
  ADD COLUMN IF NOT EXISTS reduced_motion boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS high_contrast boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS time_format varchar(8) NOT NULL DEFAULT '24h';
-- plus CHECK constraints for the allowed values
```
Impact: metadata-only add with constant defaults on PostgreSQL 11+, no table rewrite, no backfill, existing rows read the defaults, rollback = drop columns. API: extend `UpdatePreferencesDto` with `@IsIn([...])` for each value (server-side validation; unknown keys rejected by the existing whitelist), same `PUT /users/me/preferences` (ownership already from the token). Client: cookie + local copy for first paint; server value wins on login unless the local change is newer (compare `updated_at` vs a local timestamp) to avoid stale overwrite; debounce saves.
Alternative without migration: browser-only storage for theme/font. It would not follow the user across devices, which the brief prefers. Needs your decision; production migration status is separately constrained (0037/0038 not applied, see project notes).