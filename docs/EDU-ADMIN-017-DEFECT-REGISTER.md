# EDU-ADMIN-017 Defect Register

**Project:** Online Global Education  
**Branch:** `main`  
**Audit Basis:** `docs/EDU-ADMIN-016-COMPLETION-REPORT.md`, codebase & test inspection.

---

## 1. Historical Baseline Defect Verification (Phase 3)

| ID | Historical Defect | Current Status | Evidence / Regression Test |
| --- | --- | --- | --- |
| HIST-01 | Saved draft grade cannot be released | **RESOLVED (Verified)** | `AssignmentsService.evaluateSubmission` & `academic-integrity.db.spec.ts:140`; `AssessmentsService.publishAttemptResult` & `admin-examinations.spec.ts`. |
| HIST-02 | Exam marking guidance reaches students | **RESOLVED (Verified)** | `AssessmentsService.studentView` strips answer keys/guidance; `student-exposure.spec.ts` & `admin-assignments.spec.ts` (`privateNotes` omitted). |
| HIST-03 | Tutor can release exam results while exam is still active | **RESOLVED (Verified)** | `AssessmentsService.publishAttemptResult` claims only `attemptStatus in ['SUBMITTED', 'AUTO_SUBMITTED']` and `resultStatus === 'EVALUATED'`; blocks `IN_PROGRESS`. |
| HIST-04 | Tutor can assign work to unauthorized students | **RESOLVED (Verified)** | `AssignmentsService.assertTargetsInCourse` validates target membership; `tutor-assignments.spec.ts` & `tutor-scope.spec.ts`. |
| HIST-05 | Removed tutor retains course-work access | **RESOLVED (Verified)** | `AssignmentsService.assertCanManageCourse` & `AssessmentsService.assertCourseScope` check active tutor assignment on every mutation. |
| HIST-06 | Withdrawn student can still submit | **RESOLVED (Verified)** | `AssignmentsRepository.getStudentEnrolledCourseIds` restricts to `['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED']`; `academic-integrity.db.spec.ts:270`. |
| HIST-07 | Student submission rate is incorrect | **RESOLVED (Verified)** | `AdminAssignmentsService.getAnalytics` excludes `DRAFT`/`ARCHIVED`/untargeted assignments and `IN_PROGRESS` drafts (`admin-assignments.spec.ts`). |
| HIST-08 | Double-click creates duplicate resubmissions | **RESOLVED (Verified)** | `AssignmentsService.submitSubmission` uses atomic `transitionSubmission(id, ['IN_PROGRESS'], ...)` and `resubmitSubmission` checks `latest.id !== previous.id` (`academic-integrity.db.spec.ts:295`). |
| HIST-09 | Unsubmitted attempt can be returned for correction | **RESOLVED (Verified)** | `AssignmentsService.returnForRevision` requires `[...HANDED_IN, 'EVALUATED']`, rejecting `IN_PROGRESS` (`academic-integrity.db.spec.ts:306`). |
| HIST-10 | Attachment upload returns HTTP 500 | **RESOLVED (Verified)** | `AssignmentsService.initiateAssignmentUpload` & `completeAssignmentUpload` handle missing/unscanned uploads with `409 Conflict` (`academic-integrity.db.spec.ts:352`, `assignments.integration.spec.ts:185`). |

---

## 2. Newly Audited Active Defects

### DEF-001 — Cancelled or Completed Examinations Can Be Re-Published
- **Severity:** **P1** (Workflow & Academic Integrity)
- **Affected Module:** `AssessmentsModule` / `AdminExaminationsModule`
- **Affected Files & APIs:** `services/api/src/modules/assessments/assessments.service.ts` (`publishExamination`), `POST /api/v1/examinations/:examId/publish`, `POST /api/v1/admin/examinations/:id/publish`
- **Reproduction Steps:**
  1. Cancel an examination (`POST /api/v1/admin/examinations/:id/cancel` -> `status = 'CANCELLED'`).
  2. Call `POST /api/v1/admin/examinations/:id/publish`.
- **Root Cause:** `AssessmentsService.publishExamination` updated `status` to `'PUBLISHED'` without checking whether `exam.status` is `'CANCELLED'` or `'COMPLETED'`.
- **Proposed Fix:** Reject `publishExamination` with `BadRequestException` when `exam.status === 'CANCELLED' || exam.status === 'COMPLETED'`.
- **Regression Test:** Added unit test in `services/api/src/modules/admin-examinations/tests/admin-examinations.spec.ts` verifying `AssessmentsService.publishExamination` throws `BadRequestException` on `CANCELLED` examinations.
- **Final Status:** **FIXED & VERIFIED**

### DEF-002 — Environment-Blocked Test Suite (`database.module.spec.ts`) & Live DB Suites
- **Severity:** **P2** (CI/Test Environment Dependency)
- **Affected Module:** `DatabaseModule`
- **Affected Files:** `services/api/src/database/tests/database.module.spec.ts`, 31 `.db.spec.ts` suites
- **Root Cause:** `database.module.spec.ts` calls `NestFactory.createApplicationContext(AppModule)` which attempts a live PostgreSQL connection during `onModuleInit` and calls `process.exit(1)` when no PostgreSQL server is running locally.
- **Final Status:** **DOCUMENTED (Environment Dependency — No Code Defect)**

### DEF-003 — Unprovisioned Attendance & Support Ticket Schemas
- **Severity:** **P2** (Feature Gap / Prerequisite Blocker from EDU-ADMIN-009 & EDU-ADMIN-014)
- **Affected Modules:** `AdminAttendance`, `AdminSupport`
- **Root Cause:** `AttendanceRecord` and `SupportTicket` Prisma models do not exist yet; sidebar items remain marked `preview: true` without fake data.
- **Final Status:** **BLOCKED (Backlog — Requires Approved Schema Migration)**
