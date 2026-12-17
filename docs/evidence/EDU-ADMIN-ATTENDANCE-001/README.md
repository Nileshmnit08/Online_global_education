# EDU-ADMIN-ATTENDANCE-001 — Architecture Audit & Schema Proposal

## 1. Pre-Sprint Standards Check

- `CLAUDE.md`, `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`, and `docs/engineering/EDU-ENGINEERING-QA-002.md` are **missing** from the repository.
- Authoritative existing standards located: `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.
- Git state at audit time: Branch `main`, latest commit `54dd722`; all uncommitted working-tree changes (`ADMIN-USERS-002`, etc.) preserved untouched.

## 2. Existing Architecture Audit

### Database (`services/api/prisma/schema.prisma`)
- **Attendance Models:** **None exist.** Zero matches for `attendance` or `Attendance` in `schema.prisma`.
- **Migrations Directory:** `services/api/prisma/migrations/` does not exist.
- **Explicit Backend Disclosure (`services/api/src/modules/admin-academic-reports/admin-academic-reports.service.ts:125-128`):**
  - `attendanceAvailability: { status: 'UNAVAILABLE', reason: 'Dedicated AttendanceRecord schema is not yet provisioned (see EDU-ADMIN-009).' }`
- **Reusable Related Models:**
  - `LiveClass` & `LiveClassParticipant` (`live_classes`, `live_class_participants`)
  - `StudentCourseEnrolment` (`student_course_enrolments`)
  - `User` (`users`), `Course` (`courses`)

### Backend & RBAC (`services/api/src/modules/authorization/admin-roles.ts`)
- No `attendance` module exists in `services/api/src/modules/`.
- Permissions `attendance.view` and `attendance.manage` already exist:
  - `SUPER_ADMIN`, `ACADEMIC_ADMIN`, `PLATFORM_ADMIN`: `attendance.view` + `attendance.manage`
  - `OPERATIONS_ADMIN`: `attendance.view` only (cannot modify/correct records).

### Frontend
- `/admin/attendance` (`apps/web/src/app/admin/[section]/page.tsx:94-98`) renders `<ComingSoon title="Attendance management is not implemented yet" />`.
- `apps/web/src/lib/nav.ts:96` marks `attendance` with `preview: true`.

## 3. Proposed Smallest Safe Database Schema (Unapplied — Requires Approval)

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
  institutionId String?          @map("institution_id") @db.Uuid
  status        AttendanceStatus
  recordedAt    DateTime         @default(now()) @map("recorded_at") @db.Timestamptz(6)
  recordedBy    String           @map("recorded_by") @db.Uuid
  notes         String?          @db.VarChar(500)
  version       Int              @default(1)
  updatedAt     DateTime         @updatedAt @map("updated_at") @db.Timestamptz(6)

  liveClass   LiveClass                    @relation(fields: [liveClassId], references: [id], onDelete: Cascade)
  corrections AttendanceCorrectionAudit[]

  @@unique([liveClassId, studentId])
  @@index([studentId, recordedAt])
  @@index([institutionId, recordedAt])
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

  @@index([attendanceRecordId, modifiedAt])
  @@map("attendance_correction_audits")
}
```
- **Backward Compatibility:** Purely additive (new tables + enum only; adds inverse relation on `LiveClass`).
- **Rollback:** `DROP TABLE IF EXISTS attendance_correction_audits; DROP TABLE IF EXISTS attendance_records; DROP TYPE IF EXISTS "AttendanceStatus";`

## 4. Missing Business Rules Requiring Approval

1. Late-arrival grace window (minutes after `LiveClass.startAt` before `PRESENT` becomes `LATE`).
2. Whether `PARTIAL` attendance status is required.
3. Attendance locking window / submission deadline after `LiveClass.endAt`.
4. Whether tutor teaching-session attendance is derived from `LiveClass.status = 'COMPLETED'` or requires a dedicated `TutorAttendanceRecord` table.
5. `Institution` table provisioning (shared dependency with `EDU-ADMIN-REPORTS-INSTITUTION-001`).
