-- Rollback for 0038_attendance_records.sql (EDU-TUTOR-E2E-003)
-- WARNING: deletes every attendance record and correction audit. Export them first on any real database.
BEGIN;

SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS "attendance_correction_audits";
DROP TABLE IF EXISTS "attendance_records";
DROP TYPE IF EXISTS "AttendanceStatus";

COMMIT;
