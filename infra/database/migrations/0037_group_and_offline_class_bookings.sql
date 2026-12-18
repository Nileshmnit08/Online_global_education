-- =============================================================================
-- 0037_group_and_offline_class_bookings.sql (EDU-TUTOR-E2E-002)
-- Adds group-session capacity, delivery format (ONLINE/OFFLINE), and physical
-- venue fields to live_classes and tutor_services, plus discovery indexing.
-- All-or-nothing single transaction, idempotent, lock-timeout guarded.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE live_classes
  ADD COLUMN IF NOT EXISTS booking_type VARCHAR(24) NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS delivery_format VARCHAR(24) NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN IF NOT EXISTS max_capacity INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tutor_service_id UUID NULL REFERENCES tutor_services(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS venue_name VARCHAR(200) NULL,
  ADD COLUMN IF NOT EXISTS venue_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS venue_instructions TEXT NULL;

ALTER TABLE live_classes
  DROP CONSTRAINT IF EXISTS live_classes_booking_type_check,
  ADD CONSTRAINT live_classes_booking_type_check CHECK (booking_type IN ('PRIVATE', 'GROUP')),
  DROP CONSTRAINT IF EXISTS live_classes_delivery_format_check,
  ADD CONSTRAINT live_classes_delivery_format_check CHECK (delivery_format IN ('ONLINE', 'OFFLINE')),
  DROP CONSTRAINT IF EXISTS live_classes_max_capacity_check,
  ADD CONSTRAINT live_classes_max_capacity_check CHECK (max_capacity >= 1 AND max_capacity <= 500);

ALTER TABLE live_class_events
  DROP CONSTRAINT IF EXISTS live_class_events_event_type_check,
  ADD CONSTRAINT live_class_events_event_type_check CHECK (
    event_type IN (
      'CREATED',
      'UPDATED',
      'RESCHEDULED',
      'CANCELLED',
      'COMPLETED',
      'MEETING_LINK_UPDATED',
      'STUDENT_JOINED_GROUP',
      'STUDENT_LEFT_GROUP'
    )
  );

ALTER TABLE tutor_services
  ADD COLUMN IF NOT EXISTS venue_name VARCHAR(200) NULL,
  ADD COLUMN IF NOT EXISTS venue_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS venue_instructions TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_live_classes_group_discovery
  ON live_classes (booking_type, delivery_format, status, scheduled_start_at);

COMMIT;
