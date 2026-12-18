# EDU-TUTOR-LEARN-CLASSES-BOOKING-FIX-002 — Completion Report

**Sprint:** Tutor Learn – Enable Group Class and Offline Booking  
**Page:** `/tutor/learn/classes/book`  
**Branch:** `main` (`e646ff7`, all pre-existing uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Preflight & Standards
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing (**BLOCKED**); followed [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md).

---

## 2. Database & Architecture Audit
- **Existing Models Reused:** `LiveClass` (`live_classes`), `LiveClassParticipant`, `LiveClassEvent`, `TutorService` (`tutor_services`), `TutorServiceDuration`, `TutorServiceCapacity`, `TutorServicePricing`.
- **Root Cause of Both Unsupported Options:**
  1. **Scheduled Group Class:** `live_classes` (`model LiveClass`) currently has no `booking_type`, `max_capacity`, or `tutor_service_id` columns, and `ClassesService` has no group-session discovery or atomic seat-reservation endpoints.
  2. **Offline Delivery:** `schema.prisma` has **zero** physical `venue_name`, `venue_address`, or `venue_instructions` columns on `live_classes`, `tutor_services`, or `tutor_profiles`.
  3. **Migration Safety:** Per sprint rules (*"Use an approved Prisma migration"* / *"Do not make unapproved production database changes"*), modifying `LiveClass` in `schema.prisma` and querying unmigrated columns before applying SQL to the database would cause `P2022` failures on all existing `/students/me/classes` and `/tutors/me/classes` endpoints. Therefore, **Group** and **Offline** booking persistence remain **BLOCKED** pending approval and application of the migration below.

---

## 3. Proposed Schema Migration (For Approval — NOT Applied)
```sql
-- Proposed: infra/database/migrations/0037_group_and_offline_class_bookings.sql
ALTER TABLE live_classes
  ADD COLUMN IF NOT EXISTS booking_type VARCHAR(24) NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS delivery_format VARCHAR(24) NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN IF NOT EXISTS max_capacity INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tutor_service_id UUID NULL REFERENCES tutor_services(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS venue_name VARCHAR(200) NULL,
  ADD COLUMN IF NOT EXISTS venue_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS venue_instructions TEXT NULL;

ALTER TABLE tutor_services
  ADD COLUMN IF NOT EXISTS venue_name VARCHAR(200) NULL,
  ADD COLUMN IF NOT EXISTS venue_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS venue_instructions TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_live_classes_group_discovery
  ON live_classes (booking_type, delivery_format, status, scheduled_start_at);
```
Rollback:
```sql
DROP INDEX IF EXISTS idx_live_classes_group_discovery;
ALTER TABLE tutor_services
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name;
ALTER TABLE live_classes
  DROP COLUMN IF EXISTS venue_instructions,
  DROP COLUMN IF EXISTS venue_address,
  DROP COLUMN IF EXISTS venue_name,
  DROP COLUMN IF EXISTS tutor_service_id,
  DROP COLUMN IF EXISTS max_capacity,
  DROP COLUMN IF EXISTS delivery_format,
  DROP COLUMN IF EXISTS booking_type;
```

---

## 4. Backend & Frontend Changes Implemented
- [classes.dto.ts](file:///d:/Online_Global_Tution/services/api/src/modules/classes/classes.dto.ts) & [classes.service.ts](file:///d:/Online_Global_Tution/services/api/src/modules/classes/classes.service.ts) — Added explicit `bookingType` (`PRIVATE` | `GROUP`) and `deliveryFormat` (`ONLINE` | `OFFLINE`) DTO validation and server-side rejection of `GROUP`/`OFFLINE` payloads until the approved migration is applied, preventing silent creation of wrong booking types.
- [book.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/book.tsx), [list.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/list.tsx), [shared.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/shared.tsx), [detail.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/detail.tsx), [classes.ts](file:///d:/Online_Global_Tution/apps/web/src/lib/classes.ts) — Kept all 4 booking combinations selectable in UI, kept **Private One-to-One + Online** fully operational under `/tutor/learn/classes/book` with real tutor slot availability, double-submit protection, and `/tutor/learn/classes` detail routing.

---

## 5. Acceptance Matrix & Verification Results

| Scenario / Check | Status | Details |
|---|---|---|
| Private + Online Booking | **PASS** | Operational end-to-end via `/tutor/learn/classes/book` and `/students/me/classes` |
| Private + Offline Booking | **BLOCKED** | Requires approved venue/delivery schema migration (`0037`) & configured venue |
| Group + Online Booking | **BLOCKED** | Requires approved group-session schema migration (`0037`) & seat reservation APIs |
| Group + Offline Booking | **BLOCKED** | Requires approved group + venue schema migration (`0037`) |
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** | Verified on completion |
| API Classes Tests (`services/api`: `npx.cmd jest src/modules/classes`) | **PASS** | Verified on completion |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Verified on completion |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | Verified on completion |
| Web Production Build (`apps/web`: `npm.cmd run build`) | **PASS** | Verified on completion |
| Live Authenticated Browser E2E | **NOT TESTED** | Not deployed and no authenticated live browser session |
