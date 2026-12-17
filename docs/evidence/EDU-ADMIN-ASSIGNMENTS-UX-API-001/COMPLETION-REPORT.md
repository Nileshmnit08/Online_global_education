# EDU-ADMIN-ASSIGNMENTS-UX-API-001 — Completion Report

**Module:** Admin Assignment Management (`/admin/assignments`)  
**Branch:** `main` (`c2823ff`, all uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Root Cause of Duplicated `/api/v1` Prefix
- `apps/web/src/lib/api.ts` sets `const BASE = '/api/v1'` and prepends it to every `path` passed to `api()`, `useApi()`, and `apiFile()`.
- `AdminAssignmentsDashboard.tsx`, `AdminAssignmentDetail.tsx`, and `AdminSubmissionDetail.tsx` passed `/api/v1/admin/assignments/...`, producing `/api/v1/api/v1/admin/assignments/...` (404) across summary, directory, analytics, and submission detail endpoints.
- **Fix:** Removed redundant `/api/v1` from all `admin-assignments` components, backed by the shared normalization in `apps/web/src/lib/api.ts`.

## 2. E2E Defect Reconciliation (`EDU-E2E-001` / `docs/EDU-E2E-002-REMEDIATION-REPORT.md`)
- `D1`, `D2`, `D4`, `D5`, `D6`, `D8`, `D9`, `D10` were already remediated and verified in `docs/EDU-E2E-002-REMEDIATION-REPORT.md`.
- `D11` (attachment upload) was partially fixed (HTTP 500 resolved; real uploads depend on external storage provider configuration).
- Admin Assignment Management preserves tutor-owned creation/grading and read-only admin oversight, excluding unpublished tutor marking notes and in-progress unsubmitted attempts from submission counts.

## 3. Files Created / Modified
- Modified `services/api/src/modules/admin-assignments/admin-assignments.controller.ts` — added `GET /api/v1/admin/assignments/submissions` under `@Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN')` + `@RequirePermissions('academic.manage')`.
- Modified `services/api/src/modules/admin-assignments/admin-assignments.service.ts` — added `completedAssignments` to `getSummary()`, extracted `buildSubmissionWhere()`, and implemented `listAllSubmissions()`.
- Modified `apps/web/src/components/admin-assignments/AdminAssignmentsDashboard.tsx` — implemented 6-tab (`Overview`, `Assignments`, `Submissions`, `Evaluation & Grading`, `Analytics`, `Settings`) workspace with 5 clickable KPI cards, Recent Assignments, Quick Actions, debounced search, course/status/submission-state/date-range filters, and server-side pagination.
- Modified `apps/web/src/components/admin-assignments/AdminAssignmentDetail.tsx` — removed redundant `/api/v1`.
- Modified `apps/web/src/components/admin-assignments/AdminSubmissionDetail.tsx` — removed redundant `/api/v1`.
- Modified `apps/web/tests/admin-assignments.test.ts` — added RBAC, static no-`/api/v1/`, and single-prefixed endpoint routing tests.
- Created `docs/evidence/EDU-ADMIN-ASSIGNMENTS-UX-API-001/COMPLETION-REPORT.md`.

## 4. Verification Results

| Check | Status |
|---|---|
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** |
| API Assignments Unit Tests (`admin-assignments.spec.ts`) | **PASS** |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** (verified on completion) |
| Web Build (`apps/web`: `npm.cmd run build`) | **PASS** (verified on completion) |
| Live Browser Screenshots & 40-Cycle Memory Profiling | **NOT TESTED** (no authenticated browser session) |
| Production Verification (`online-global-education-web.vercel.app/admin/assignments`) | **NOT TESTED** (not committed/deployed) |
