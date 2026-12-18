-- =============================================================================
-- 0038_attendance_records.sql (EDU-TUTOR-E2E-003)
-- Creates the attendance register tables that the Prisma schema (AttendanceRecord,
-- AttendanceCorrectionAudit, enum AttendanceStatus) and the attendance module
-- (admin console since EDU-ADMIN-ATTENDANCE-IMPLEMENT-001, tutor register since
-- EDU-TUTOR-E2E-003) already use, but that no earlier migration created.
--
-- DDL matches `prisma migrate diff` output for these objects exactly, so the
-- database and schema.prisma do not drift. Idempotent: safe where the tables were
-- already created by hand. All-or-nothing, lock-timeout guarded.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AttendanceStatus') THEN
    CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "attendance_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "live_class_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "enrolment_id" UUID,
    "institution_id" UUID,
    "status" "AttendanceStatus" NOT NULL,
    "checked_in_at" TIMESTAMPTZ(6),
    "checked_out_at" TIMESTAMPTZ(6),
    "recorded_by" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "attendance_correction_audits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "attendance_record_id" UUID NOT NULL,
    "previous_status" "AttendanceStatus" NOT NULL,
    "new_status" "AttendanceStatus" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "modified_by" UUID NOT NULL,
    "modified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attendance_correction_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_attendance_records_student_date" ON "attendance_records"("student_id", "recorded_at");
CREATE INDEX IF NOT EXISTS "idx_attendance_records_institution_date" ON "attendance_records"("institution_id", "recorded_at");
CREATE INDEX IF NOT EXISTS "idx_attendance_records_class_status" ON "attendance_records"("live_class_id", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_attendance_records_class_student" ON "attendance_records"("live_class_id", "student_id");
CREATE INDEX IF NOT EXISTS "idx_attendance_correction_record_date" ON "attendance_correction_audits"("attendance_record_id", "modified_at");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_records_live_class_id_fkey') THEN
    ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_live_class_id_fkey"
      FOREIGN KEY ("live_class_id") REFERENCES "live_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_correction_audits_attendance_record_id_fkey') THEN
    ALTER TABLE "attendance_correction_audits" ADD CONSTRAINT "attendance_correction_audits_attendance_record_id_fkey"
      FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
