-- =============================================================================
-- 0031_certificates.sql  (EDU-WEB-020)
-- STATUS: NOT APPLIED to any hosted database. Review, then apply by hand. Requires 0030.
--
-- Adds three tables. No existing table, column or row is changed.
--   course_certificate_rules  which courses award a certificate and what must be passed
--   certificates              one per student and course, with the details as printed
--   certificate_events        issue and revocation history
--
-- All-or-nothing (single transaction) and safe to run twice.
-- Row level security is enabled with no policy: only the table owner, which the API connects
-- as, can read or write. Supabase's own REST roles get nothing.
--
-- Rollback (destroys issued certificates):
--   DROP TABLE certificate_events, certificates, course_certificate_rules;
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS course_certificate_rules (
    course_id                uuid PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
    is_enabled               boolean NOT NULL DEFAULT false,
    required_examination_ids uuid[] NOT NULL DEFAULT '{}',
    required_assignment_ids  uuid[] NOT NULL DEFAULT '{}',
    updated_by               uuid NOT NULL REFERENCES users(id),
    updated_at               timestamptz NOT NULL DEFAULT now(),
    -- A certificate must rest on at least one examination: lesson completion alone is self-reported.
    CONSTRAINT ck_certificate_rule_needs_examination
        CHECK (NOT is_enabled OR cardinality(required_examination_ids) > 0)
);

CREATE TABLE IF NOT EXISTS certificates (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    certificate_number varchar(40) NOT NULL UNIQUE,
    -- RESTRICT: an issued certificate is a historical record and is not deleted along with its owner.
    student_id         uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    course_id          uuid NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
    recipient_name     varchar(320) NOT NULL,
    course_title       varchar(200) NOT NULL,
    issuer_name        varchar(150) NOT NULL,
    completed_at       timestamptz NOT NULL,
    issued_at          timestamptz NOT NULL DEFAULT now(),
    status             varchar(16) NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'REVOKED')),
    revoked_at         timestamptz,
    revocation_reason  varchar(500),
    CONSTRAINT uq_certificate_student_course UNIQUE (student_id, course_id),
    CONSTRAINT ck_certificate_revocation
        CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL AND revocation_reason IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS certificate_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    certificate_id uuid NOT NULL REFERENCES certificates(id) ON DELETE RESTRICT,
    event_type     varchar(16) NOT NULL CHECK (event_type IN ('ISSUED', 'REVOKED')),
    actor_user_id  uuid NOT NULL REFERENCES users(id),
    reason         varchar(500),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_certificate_events_certificate ON certificate_events(certificate_id);
CREATE INDEX IF NOT EXISTS idx_certificates_issued_at ON certificates(issued_at DESC);

ALTER TABLE course_certificate_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE certificate_events ENABLE ROW LEVEL SECURITY;

COMMIT;
