# EDU-ADMIN-009 — Completion & Blocker Report
## Attendance Management & Monitoring UI + Backend Integration

**Project:** Online Global Education  
**Branch:** `main`  
**Date:** 2026-12-17  
**Status:** **BLOCKED (Missing Core Attendance Schema & Tracking Infrastructure)**  

---

## 1. Phase 1 — Attendance Architecture Audit Findings

Per Phase 1 (*"If attendance infrastructure is missing, identify the exact missing dependency and report it before making schema changes"*):

1. **Prisma Schema (`services/api/prisma/schema.prisma`):**
   - **No** `Attendance`, `StudentAttendance`, `TutorAttendance`, or `AttendanceCorrection` models exist.
   - `LiveClassParticipant` (`schema.prisma:3015-3029`) only stores `participantRole` (`ATTENDEE`) and `status` (`INVITED`) for class invitations — it has no attendance status (`PRESENT`, `ABSENT`, `LATE`, `EXCUSED`), check-in/out timestamps, or correction history.
2. **Existing Services:**
   - `DefaultAttendanceSummaryProvider` (`services/api/src/modules/parents/monitoring/default-monitoring-providers.ts:20-45`) explicitly returns `integrationStatus: 'NOT_INTEGRATED'` with `null` counts and percentage.
   - `StudentsService` (`services/api/src/modules/students/students.service.ts:316-320`) explicitly returns `attendance: { status: 'NOT_INTEGRATED', percentage: null, message: 'Attendance tracking will appear once live classes are integrated.' }`.
3. **Tutor Attendance:**
   - No tutor attendance model or verified business rule exists (and Phase 6 prohibits inferring tutor attendance from completed class counts).
4. **Placeholder UI:**
   - `/admin/attendance` remains an explicit `ComingSoon` placeholder in `apps/web/src/app/admin/[section]/page.tsx` so no fake statistics or nonfunctional UI are exposed.

---

## 2. Exact Missing Dependencies Blocking EDU-ADMIN-009

Before `/admin/attendance`, `/admin/attendance/students/:studentId`, `/admin/attendance/tutors`, attendance corrections, and attendance reports can be implemented without fabricating data or creating a parallel system:

1. **Reviewed Prisma Migration** adding:
   - `AttendanceRecord` (linking `liveClassId`, `userId`, `role`, `status` [`PRESENT` | `ABSENT` | `LATE` | `EXCUSED`], `recordedBy`, `recordedAt`, unique `[liveClassId, userId]`).
   - `AttendanceCorrection` (linking `attendanceRecordId`, `previousStatus`, `newStatus`, `reason`, `correctedBy`, `correctedAt` to preserve immutable correction history).
2. **Core Attendance Recording Workflow** (in `ClassesService` / `LiveClass` lifecycle) so `DefaultAttendanceSummaryProvider` and `StudentsService` transition from `NOT_INTEGRATED` to real `AttendanceRecord` queries.
3. **Explicit Business Rule** for Tutor Attendance (if `/admin/attendance/tutors` is required).

---

## 3. Audit Matrix

| Check | Status | Notes |
|---|---|---|
| Preconditions (`git status`, `EDU-ADMIN-008` verified) | **PASS** | `EDU-ADMIN-008` passed and uncommitted work preserved on `main`. |
| Phase 1 Architecture Audit | **PASS** | Verified absence of attendance tables & `NOT_INTEGRATED` providers. |
| Phase 2–7 Attendance Dashboard, Corrections, Reports | **BLOCKED** | Blocked pending approved Prisma schema migration for `AttendanceRecord` & `AttendanceCorrection`. |
| Database Changes | **NOT TESTED** | No schema changes made without explicit approval per Phase 1 rule. |
| Builds & Tests | **NOT TESTED** | No code changes introduced in EDU-ADMIN-009. |

---

## 4. Files Created / Modified

- **Created:** `docs/EDU-ADMIN-009-COMPLETION-REPORT.md`
- **Modified:** None (all existing uncommitted work on `main` preserved).

---

## 5. Git Status

Branch `main` — preserves all uncommitted work from `EDU-ADMIN-001` through `EDU-ADMIN-008` and `SMTP-CONFIG-TEMPLATE.txt`.
