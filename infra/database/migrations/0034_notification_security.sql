-- =============================================================================
-- 0034_notification_security.sql  (EDU-WEB-032)
-- STATUS: NOT APPLIED to any hosted database. Review, then apply by hand.
--
-- Row level security with no policy on the notification tables, so only the table owner (the API) can read or write
-- them. No table, column or row changes. Safe to run twice.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE IF EXISTS notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS notification_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS notification_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS user_device_tokens ENABLE ROW LEVEL SECURITY;

COMMIT;
