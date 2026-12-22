-- =============================================================================
-- CORRECTED ROLLBACK FOR 0037_group_and_offline_class_bookings.sql
-- DOCUMENTATION ONLY. NOT EXECUTED IN EDU-PAR-004. DO NOT RUN without separate,
-- explicit approval. The owner's EDU-PAR-004 decision: do not reapply or roll back 0037/0038.
--
-- Why "corrected": the earlier rollback note dropped the widened check on
-- live_class_events but did not put back the original 0033 check, which would
-- leave event_type unconstrained. This version restores the exact 0033 check,
-- and refuses to run while any row uses an event type only 0037 allows
-- (UPDATED, STUDENT_JOINED_GROUP, STUDENT_LEFT_GROUP) or while a class or
-- service uses a group/offline/venue value that would be lost.
--
-- Consequence: the deployed API and web code use these columns (group and
-- offline classes, EDU-TUTOR-E2E-002) and would fail after this rollback. Roll
-- the code back first.
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM live_class_events WHERE event_type IN ('UPDATED', 'STUDENT_JOINED_GROUP', 'STUDENT_LEFT_GROUP')) THEN
    RAISE EXCEPTION 'live_class_events uses event types added by 0037; the 0033 check cannot be restored';
  END IF;
  IF EXISTS (SELECT 1 FROM live_classes WHERE booking_type <> 'PRIVATE' OR delivery_format <> 'ONLINE' OR max_capacity <> 1
             OR tutor_service_id IS NOT NULL OR venue_name IS NOT NULL OR venue_address IS NOT NULL OR venue_instructions IS NOT NULL) THEN
    RAISE EXCEPTION 'live_classes holds group, offline or venue data that this rollback would destroy';
  END IF;
  IF EXISTS (SELECT 1 FROM tutor_services WHERE venue_name IS NOT NULL OR venue_address IS NOT NULL OR venue_instructions IS NOT NULL) THEN
    RAISE EXCEPTION 'tutor_services holds venue data that this rollback would destroy';
  END IF;
END
$guard$;

DROP INDEX IF EXISTS idx_live_classes_group_discovery;

ALTER TABLE live_class_events
  DROP CONSTRAINT IF EXISTS live_class_events_event_type_check,
  ADD CONSTRAINT live_class_events_event_type_check
    CHECK (event_type IN ('CREATED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED', 'MEETING_LINK_UPDATED')); -- as in 0033

ALTER TABLE live_classes
  DROP CONSTRAINT IF EXISTS live_classes_booking_type_check,
  DROP CONSTRAINT IF EXISTS live_classes_delivery_format_check,
  DROP CONSTRAINT IF EXISTS live_classes_max_capacity_check,
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name,
  DROP COLUMN IF EXISTS tutor_service_id,
  DROP COLUMN IF EXISTS max_capacity,
  DROP COLUMN IF EXISTS delivery_format,
  DROP COLUMN IF EXISTS booking_type;

ALTER TABLE tutor_services
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name;

COMMIT;
