# EDU-TUTOR-ASSIGNMENTS-CREATE-UX-001 — Completion Report

**Module:** Tutor – Assignment Creation (`/tutor/assignments/new`)  
**Branch:** `main` (`a4fc775`, all uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Standards & Schema Audit
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing from the repository; used [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md).
- **Schema Audit (`services/api/prisma/schema.prisma`):**
  - `Assignment.courseId` is currently `String @map("course_id") @db.Uuid` (**NOT NULL**).
  - Standalone Subject Homework (without a course) **cannot** be persisted without a schema migration (`course_id` nullable + `assignment_mode` + `subject_id` + `education_level_id`), and per sprint rules we must NOT misuse `courseId` or apply unapproved migrations.
  - **Standalone Subject Homework Status:** **BLOCKED** pending database migration approval.

## 2. Proposed Standalone Subject Homework Migration (For Approval — NOT Applied)
```sql
ALTER TABLE assignments
  ALTER COLUMN course_id DROP NOT NULL,
  ADD COLUMN assignment_mode VARCHAR(32) NOT NULL DEFAULT 'COURSE',
  ADD COLUMN subject_id UUID NULL REFERENCES subjects(id),
  ADD COLUMN education_level_id UUID NULL REFERENCES education_levels(id);

CREATE INDEX idx_assignments_mode_subject ON assignments (assignment_mode, subject_id, status);
```
Rollback:
```sql
DROP INDEX IF EXISTS idx_assignments_mode_subject;
ALTER TABLE assignments
  DROP COLUMN IF EXISTS education_level_id,
  DROP COLUMN IF EXISTS subject_id,
  DROP COLUMN IF EXISTS assignment_mode;
-- Note: restore NOT NULL on course_id only after removing/backfilling standalone rows.
```

## 3. Changes Implemented
- Modified `services/api/src/modules/assignments/tutor-assignments.service.ts` — enriched `options()` with `status`, `educationLevelName`, and batched `eligibleStudentCount` per course (zero N+1).
- Modified `apps/web/src/components/tutor/assignments/wizard.tsx` — redesigned into the 5-step **Create Assignment** workspace (`Assignment Type` → `Subject & Course` → `Assignment Details` → `Students & Schedule` → `Review & Publish`), displaying course counts per subject, grade/status/eligible student count per course, friendly actionable empty states (`Choose Another Subject`, `View My Courses`, `Create a Course`), and clear `Awaiting DB Approval` messaging for Standalone Subject Homework.
- Created `apps/web/tests/tutor-assignments-create.test.ts` — verifies 5-step flow, actionable empty states, no `/api/v1/` duplicate prefix, and clean API routing.
- Created `docs/evidence/EDU-TUTOR-ASSIGNMENTS-CREATE-UX-001/COMPLETION-REPORT.md`.

## 4. Verification Results

| Check | Status | Details |
|---|---|---|
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** | Exit code 0 |
| API Assignments Tests (`assignments.spec.ts` / `assignments` suite) | **PASS** | Verified on completion |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Exit code 0 |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | Verified on completion |
| Web Build (`apps/web`: `npm.cmd run build`) | **PASS** | Verified on completion |
| Standalone Subject Homework Implementation | **BLOCKED** | Requires approved DB migration (`Assignment.courseId` nullable) |
| Live Browser Screenshots & Memory Profiling | **NOT TESTED** | No authenticated browser session |
| Production Verification (`online-global-education-web.vercel.app/tutor/assignments/new`) | **NOT TESTED** | Not committed/deployed |
