-- Rollback for 0037_group_and_offline_class_bookings.sql
BEGIN;

SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS idx_live_classes_group_discovery;

ALTER TABLE tutor_services
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name;

ALTER TABLE live_classes
  DROP CONSTRAINT IF EXISTS live_classes_max_capacity_check,
  DROP CONSTRAINT IF EXISTS live_classes_delivery_format_check,
  DROP CONSTRAINT IF EXISTS live_classes_booking_type_check,
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name,
  DROP COLUMN IF EXISTS tutor_service_id,
  DROP COLUMN IF EXISTS max_capacity,
  DROP COLUMN IF EXISTS delivery_format,
  DROP COLUMN IF EXISTS booking_type;

COMMIT;
