-- =============================================================================
-- 0033_class_sessions.sql  (EDU-WEB-025)
-- STATUS: NOT APPLIED to any hosted database. Review, then apply by hand.
--
-- Makes the live class tables from 0001 usable. No table, column or row is removed.
--   live_classes.tutor_id pointed at the legacy tutors table, which the application never writes;
--   it now points at tutor_profiles. New columns, checks and a history table are added.
--   Row level security is enabled with no policy, so only the table owner (the API) can read or
--   write. This removes the permissive tenant policy on live_classes.
--
-- All-or-nothing (single transaction) and safe to run twice.
-- Read-only preflight (expect 0):
--   select count(*) from live_classes c where not exists (select 1 from tutor_profiles t where t.id = c.tutor_id);
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE orphans bigint;
BEGIN
    SELECT count(*) INTO orphans FROM live_classes c WHERE NOT EXISTS (SELECT 1 FROM tutor_profiles t WHERE t.id = c.tutor_id);
    IF orphans > 0 THEN
        RAISE EXCEPTION '0033 aborted: % rows in live_classes have a tutor_id that is not a tutor profile', orphans;
    END IF;
END $$;

ALTER TABLE live_classes
    DROP CONSTRAINT IF EXISTS live_classes_tutor_id_fkey,
    ADD CONSTRAINT live_classes_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS timezone varchar(64) NOT NULL DEFAULT 'UTC',
    ADD COLUMN IF NOT EXISTS meeting_url text,
    ADD COLUMN IF NOT EXISTS cancellation_reason text,
    ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    DROP CONSTRAINT IF EXISTS live_classes_status_check,
    ADD CONSTRAINT live_classes_status_check CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')),
    DROP CONSTRAINT IF EXISTS live_classes_time_check,
    ADD CONSTRAINT live_classes_time_check CHECK (scheduled_end_at > scheduled_start_at),
    DROP CONSTRAINT IF EXISTS live_classes_meeting_url_check,
    ADD CONSTRAINT live_classes_meeting_url_check CHECK (meeting_url IS NULL OR meeting_url LIKE 'https://%');

CREATE INDEX IF NOT EXISTS idx_live_class_participants_user ON live_class_participants(user_id);

CREATE TABLE IF NOT EXISTS live_class_events (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    live_class_id     uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    actor_user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
    event_type        varchar(32) NOT NULL
        CHECK (event_type IN ('CREATED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED', 'MEETING_LINK_UPDATED')),
    previous_start_at timestamptz,
    previous_end_at   timestamptz,
    new_start_at      timestamptz,
    new_end_at        timestamptz,
    reason            text,
    created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_class_events_class ON live_class_events(live_class_id, created_at);

DROP POLICY IF EXISTS tenant_isolation_live_classes ON live_classes;
ALTER TABLE live_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_class_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_class_events ENABLE ROW LEVEL SECURITY;

COMMIT;
