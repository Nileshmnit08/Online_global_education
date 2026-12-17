# EDU-ADMIN-ATTENDANCE-DB-001 — Attendance Architecture Reconciliation & Database Proposal

> **Proposal Only:** No Prisma schema changes, migrations, or code modifications were applied.

## 1. Architecture Reconciliation (`EDU-ADMIN-009` vs `EDU-ADMIN-ATTENDANCE-001`)

| Dimension | `docs/EDU-ADMIN-009-COMPLETION-REPORT.md` | Current Codebase (`main`, `54dd722`) | Reconciliation |
|---|---|---|---|
| Why deferred | Missing `AttendanceRecord` & `AttendanceCorrection` tables | Still missing in `services/api/prisma/schema.prisma` | Original `EDU-ADMIN-009` design was **not superseded**; migration was never created/approved. |
| Parent / Student providers | `DefaultAttendanceSummaryProvider` & `StudentsService` returned `NOT_INTEGRATED` | Unchanged (`default-monitoring-providers.ts:20-45`, `students.service.ts:316-320`) | Both providers can be wired to `AttendanceRecord` once migrated. |
| Admin Academic Reports | N/A | `admin-academic-reports.service.ts:127` explicitly cites `EDU-ADMIN-009` | Will transition from `UNAVAILABLE` to real aggregation after migration. |
| Class & Enrolment relations | `LiveClass`, `LiveClassParticipant` (`INVITED` only) | `LiveClass` (`live_classes`), `StudentCourseEnrolment` (`student_course_enrolments`) | `AttendanceRecord` should link `liveClassId` + `studentId` (+ optional `enrolmentId` + `institutionId`). |
| Tutor Attendance | Explicitly prohibited inferring from completed class counts | No tutor attendance model or rule exists | Keep **separate** from student `AttendanceRecord`; evaluate separate `TutorSessionAttendance` only after business-rule approval. |

## 2. Complete Proposed Prisma Design (Unapplied)

```prisma
enum AttendanceStatus {
  PRESENT
  ABSENT
  LATE
  EXCUSED
}

model AttendanceRecord {
  id            String           @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  liveClassId   String           @map("live_class_id") @db.Uuid
  studentId     String           @map("student_id") @db.Uuid
  enrolmentId   String?          @map("enrolment_id") @db.Uuid
  institutionId String?          @map("institution_id") @db.Uuid
  status        AttendanceStatus
  checkedInAt   DateTime?        @map("checked_in_at") @db.Timestamptz(6)
  checkedOutAt  DateTime?        @map("checked_out_at") @db.Timestamptz(6)
  recordedBy    String           @map("recorded_by") @db.Uuid
  recordedAt    DateTime         @default(now()) @map("recorded_at") @db.Timestamptz(6)
  notes         String?          @db.VarChar(500)
  version       Int              @default(1)
  updatedAt     DateTime         @updatedAt @map("updated_at") @db.Timestamptz(6)

  liveClass   LiveClass                   @relation(fields: [liveClassId], references: [id], onDelete: Cascade)
  corrections AttendanceCorrectionAudit[]

  @@unique([liveClassId, studentId], map: "uq_attendance_records_class_student")
  @@index([studentId, recordedAt], map: "idx_attendance_records_student_date")
  @@index([institutionId, recordedAt], map: "idx_attendance_records_institution_date")
  @@index([liveClassId, status], map: "idx_attendance_records_class_status")
  @@map("attendance_records")
}

model AttendanceCorrectionAudit {
  id                 String           @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  attendanceRecordId String           @map("attendance_record_id") @db.Uuid
  previousStatus     AttendanceStatus @map("previous_status")
  newStatus          AttendanceStatus @map("new_status")
  reason             String           @db.VarChar(500)
  modifiedBy         String           @map("modified_by") @db.Uuid
  modifiedAt         DateTime         @default(now()) @map("modified_at") @db.Timestamptz(6)

  record AttendanceRecord @relation(fields: [attendanceRecordId], references: [id], onDelete: Cascade)

  @@index([attendanceRecordId, modifiedAt], map: "idx_attendance_correction_record_date")
  @@map("attendance_correction_audits")
}
```

### Index Justification
- `uq_attendance_records_class_student (live_class_id, student_id)`: Prevents duplicate attendance records per student per class session.
- `idx_attendance_records_student_date (student_id, recorded_at)`: Powers student attendance history and date-range filters.
- `idx_attendance_records_institution_date (institution_id, recorded_at)`: Enforces tenant-isolated institution dashboard & export queries.
- `idx_attendance_records_class_status (live_class_id, status)`: Powers class-wise present/absent/late/excused counts.
- `idx_attendance_correction_record_date (attendance_record_id, modified_at)`: Powers chronological audit trail per record.

## 3. Forward-Only SQL Migration & Rollback Plan (Unapplied)

### Forward Migration SQL
```sql
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

CREATE TABLE "attendance_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "live_class_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "enrolment_id" UUID,
  "institution_id" UUID,
  "status" "AttendanceStatus" NOT NULL,
  "checked_in_at" TIMESTAMPTZ(6),
  "checked_out_at" TIMESTAMPTZ(6),
  "recorded_by" UUID NOT NULL,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "notes" VARCHAR(500),
  "version" INTEGER NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_records_live_class_id_fkey"
    FOREIGN KEY ("live_class_id") REFERENCES "live_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_attendance_records_class_student" ON "attendance_records"("live_class_id", "student_id");
CREATE INDEX "idx_attendance_records_student_date" ON "attendance_records"("student_id", "recorded_at");
CREATE INDEX "idx_attendance_records_institution_date" ON "attendance_records"("institution_id", "recorded_at");
CREATE INDEX "idx_attendance_records_class_status" ON "attendance_records"("live_class_id", "status");

CREATE TABLE "attendance_correction_audits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attendance_record_id" UUID NOT NULL,
  "previous_status" "AttendanceStatus" NOT NULL,
  "new_status" "AttendanceStatus" NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "modified_by" UUID NOT NULL,
  "modified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "attendance_correction_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_correction_audits_attendance_record_id_fkey"
    FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_attendance_correction_record_date" ON "attendance_correction_audits"("attendance_record_id", "modified_at");
```

### Rollback SQL
```sql
DROP TABLE IF EXISTS "attendance_correction_audits";
DROP TABLE IF EXISTS "attendance_records";
DROP TYPE IF EXISTS "AttendanceStatus";
```

### Existing-Data Compatibility & Verification Plan
- **Compatibility:** 100% additive; zero modifications to existing `live_classes`, `live_class_participants`, or `student_course_enrolments` rows.
- **Verification Plan (after approval):** Run `prisma validate`, apply migration in staging, verify `\d+ attendance_records` & `EXPLAIN ANALYZE` on student/institution/class queries, and run integration tests for unique constraint (`23505`) and optimistic `version` locking.

## 4. Proposed API Design (Requires Schema Approval)

- `GET /api/v1/admin/attendance/summary` (`attendance.view`) — Institution-scoped & date-ranged aggregate counts (`present`, `absent`, `late`, `excused`, `pendingSubmission`, `conductedClasses`).
- `GET /api/v1/admin/attendance/classes/:liveClassId` (`attendance.view`) — Class attendance roster + records + submission status.
- `POST /api/v1/admin/attendance/classes/:liveClassId/submit` (`attendance.manage`) — Bulk mark/upsert attendance for eligible participants (validates `LiveClass.status !== 'CANCELLED'` and enrolment/invitation).
- `GET /api/v1/admin/attendance/students/:studentId` (`attendance.view`) — Paginated student attendance history + eligible-session denominator rate.
- `PATCH /api/v1/admin/attendance/records/:recordId` (`attendance.manage`) — Optimistic-locked (`version`) correction creating an immutable `AttendanceCorrectionAudit` row (`previousStatus`, `newStatus`, `reason`, `modifiedBy`, `modifiedAt`).
- `GET /api/v1/admin/attendance/records/:recordId/audit` (`attendance.view`) — Chronological correction history.
- `GET /api/v1/admin/attendance/reports` & `GET /api/v1/admin/attendance/export` (`attendance.view`) — Institution-isolated reports & CSV/PDF export.

## 5. Business Rules & Approval Checklist

| Decision Item | Current State | Proposed Rule Requiring Approval |
|---|---|---|
| Attendance statuses | Not defined in DB | `PRESENT`, `ABSENT`, `LATE`, `EXCUSED` (confirm if `PARTIAL` is needed) |
| Late grace period | Not defined | e.g., `> 10 minutes` after `LiveClass.startAt` = `LATE` |
| Cancelled / unconducted classes | `LiveClass.status = 'CANCELLED'` excluded in `ClassesService` | Exclude `CANCELLED` and future `SCHEDULED` classes from attendance denominator |
| Pending attendance | Not defined | `LiveClass` past `endAt` (`status = 'COMPLETED'` or ended) with fewer `AttendanceRecord` rows than eligible participants |
| Locking & corrections | Not defined | Editable by tutor for 24h after `endAt`; afterwards only `attendance.manage` admins with mandatory `reason` |
| Timezone handling | `LiveClass` stores UTC `Timestamptz` + `timezone` | Store UTC `Timestamptz`; filter/display in requested IANA `timezone` |
| Tutor attendance | Explicitly deferred in `EDU-ADMIN-009` | Keep separate from student `AttendanceRecord`; approve whether `TutorSessionAttendance` is needed |
