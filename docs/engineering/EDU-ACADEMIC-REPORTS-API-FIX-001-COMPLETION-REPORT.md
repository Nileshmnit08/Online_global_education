# EDU-ACADEMIC-REPORTS-API-FIX-001 Completion Report

**Scope:** Admin Academic Reports (`/admin/academic-reports` and all sub-tabs)  
**Branch:** `main` (uncommitted local fix; existing uncommitted work preserved)  
**Status:** Local fix implemented and verified; Production verification **NOT TESTED** (not deployed)

## 1. Root Cause

`apps/web/src/lib/api.ts` sets `const BASE = '/api/v1'` and prepends it to every `path` passed to `api()` / `useApi()`.  
`apps/web/src/components/admin-academic-reports/AdminAcademicReportsDashboard.tsx` and `AdminStudentAcademicReportDetail.tsx` passed paths that already began with `/api/v1/admin/academic-reports/...`, causing requests to be sent to `/api/v1/api/v1/admin/academic-reports/...`.  
In addition, `handleExport` in `AdminAcademicReportsDashboard.tsx` used a raw `fetch('/api/v1/admin/academic-reports/export?...')` without the central `apiFile` helper (missing `Authorization: Bearer` header and 401 token-refresh handling).

On the backend, `services/api/src/main.ts` does not configure a global prefix, and `AdminAcademicReportsController` (`services/api/src/modules/admin-academic-reports/admin-academic-reports.controller.ts`) is mounted at `@Controller('api/v1/admin/academic-reports')`, so `/api/v1/api/v1/...` resulted in 404 `Cannot GET`.

## 2. Exact Changes

1. `apps/web/src/components/admin-academic-reports/AdminAcademicReportsDashboard.tsx`
   - Removed the duplicate `/api/v1` prefix from all five `useApi(...)` calls (`overview`, `students`, `courses`, `tutors`, `at-risk-students`).
   - Replaced raw `fetch` in `handleExport` with `apiFile('/admin/academic-reports/export?...')` from `@/lib/api`.
2. `apps/web/src/components/admin-academic-reports/AdminStudentAcademicReportDetail.tsx`
   - Removed the duplicate `/api/v1` prefix from `useApi('/admin/academic-reports/students/${studentId}')`.
3. `apps/web/tests/admin-academic-reports.test.ts`
   - Added unit tests verifying no `/api/v1/` prefix in academic report components, exact single-prefixed request URLs for all five tabs + student detail + export, and 401/403/500 error propagation.

## 3. Tests Passed and Failed

| Check | Command | Result |
|---|---|---|
| API Type-Check | `services/api`: `npx.cmd tsc --noEmit` | **PASS** |
| Web Type-Check | `apps/web`: `npm.cmd run typecheck` | **PASS** |
| API Academic Reports Unit Tests | `services/api`: `npx.cmd jest src/modules/admin-academic-reports/tests/admin-academic-reports.spec.ts` | **PASS** (5/5) |
| Web Focused Academic Reports & API Tests | `apps/web`: `npx.cmd vitest run tests/admin-academic-reports.test.ts tests/api.test.ts` | **PASS** (9/9) |
| Web Full Unit Test Suite | `apps/web`: `npm.cmd test` | **PASS** (46 files / 489 tests passed; 1 file / 2 tests skipped: `apiUrl.live.test.ts`) |
| API Build | `services/api`: `npm.cmd run build` | **PASS** |
| Web Build | `apps/web`: `npm.cmd run build` | **PASS** |

No tests failed.

## 4. Production Verification Status

- **Status:** **NOT TESTED**
- **Reason:** Per micro-sprint rules, no commit, push, or Vercel deployment was performed, and authenticated production admin browser access was not exercised against deployed code.

## 5. Remaining Blockers

- Deployment of the updated `apps/web` bundle to Vercel is required before production (`https://online-global-education-web.vercel.app/admin/academic-reports`) reflects this fix and can be verified in a live browser session.

## 6. Acceptance Criteria Summary

| Criterion | Status |
|---|---|
| All five report tabs use correctly constructed API URLs | **PASS** |
| No duplicated API prefix (`/api/v1/api/v1/`) | **PASS** |
| Existing authentication and RBAC remain intact | **PASS** |
| No unrelated changes (existing uncommitted work preserved) | **PASS** |
| All relevant tests pass | **PASS** |
| No mock data | **PASS** |
| Production verification | **NOT TESTED** |
