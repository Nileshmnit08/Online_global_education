# EDU-ACADEMIC-REPORTS-API-FIX-001 — Evidence & Root-Cause Analysis

## 1. Root Cause Analysis

1. **Central API Client Prefix (`apps/web/src/lib/api.ts`)**:
   - `BASE` is defined as `'/api/v1'` (line 22).
   - `send(path, init)` constructs the request URL as `` `${BASE}${path}` `` (line 47).
   - `useApi<T>(path)` in `apps/web/src/components/query.tsx` delegates directly to `api<T>(path!, { signal })`.
2. **Next.js Rewrite Proxy (`apps/web/next.config.ts`)**:
   - Rewrites `/api/v1/:path*` to `${API_URL}/api/v1/:path*` (line 24).
3. **Backend Controller (`services/api/src/modules/admin-academic-reports/admin-academic-reports.controller.ts`)**:
   - `services/api/src/main.ts` does not set a global prefix; controllers declare their full route prefix.
   - `AdminAcademicReportsController` is mounted at `@Controller('api/v1/admin/academic-reports')` with endpoints:
     - `GET /api/v1/admin/academic-reports/overview`
     - `GET /api/v1/admin/academic-reports/students`
     - `GET /api/v1/admin/academic-reports/students/:studentId`
     - `GET /api/v1/admin/academic-reports/courses`
     - `GET /api/v1/admin/academic-reports/tutors`
     - `GET /api/v1/admin/academic-reports/at-risk-students`
     - `GET /api/v1/admin/academic-reports/export`
4. **Frontend Duplicate Prefix**:
   - `apps/web/src/components/admin-academic-reports/AdminAcademicReportsDashboard.tsx` passed `/api/v1/admin/academic-reports/...` to `useApi(...)` for all five tabs, and used raw `fetch('/api/v1/admin/academic-reports/export?...')` (without `apiFile` / bearer auth).
   - `apps/web/src/components/admin-academic-reports/AdminStudentAcademicReportDetail.tsx` also passed `/api/v1/admin/academic-reports/students/${studentId}` to `useApi(...)`.
   - Prepending `BASE = '/api/v1'` produced `/api/v1/api/v1/admin/academic-reports/...`, which NestJS rejected with 404 `Cannot GET /api/v1/api/v1/admin/academic-reports/...`.

## 2. Before / After Request URLs

| Section / Action | Before (Broken) | After (Fixed) |
|---|---|---|
| Overview | `GET /api/v1/api/v1/admin/academic-reports/overview?page=1&pageSize=20` | `GET /api/v1/admin/academic-reports/overview?page=1&pageSize=20` |
| Student Performance | `GET /api/v1/api/v1/admin/academic-reports/students?page=1&pageSize=20` | `GET /api/v1/admin/academic-reports/students?page=1&pageSize=20` |
| Course Performance | `GET /api/v1/api/v1/admin/academic-reports/courses?page=1&pageSize=20` | `GET /api/v1/admin/academic-reports/courses?page=1&pageSize=20` |
| Tutor Performance | `GET /api/v1/api/v1/admin/academic-reports/tutors?page=1&pageSize=20` | `GET /api/v1/admin/academic-reports/tutors?page=1&pageSize=20` |
| At-Risk Students | `GET /api/v1/api/v1/admin/academic-reports/at-risk-students?page=1&pageSize=20` | `GET /api/v1/admin/academic-reports/at-risk-students?page=1&pageSize=20` |
| Student Detail | `GET /api/v1/api/v1/admin/academic-reports/students/:studentId` | `GET /api/v1/admin/academic-reports/students/:studentId` |
| Export (CSV/PDF) | raw `fetch('/api/v1/admin/academic-reports/export?...')` (no Bearer token) | `apiFile('/admin/academic-reports/export?...')` -> `GET /api/v1/admin/academic-reports/export?...` with Bearer auth & 401 refresh |

## 3. Changed File List

- `apps/web/src/components/admin-academic-reports/AdminAcademicReportsDashboard.tsx`
- `apps/web/src/components/admin-academic-reports/AdminStudentAcademicReportDetail.tsx`
- `apps/web/tests/admin-academic-reports.test.ts`

## 4. Test & Build Results

- **API type-check** (`services/api`: `npx.cmd tsc --noEmit`): PASS (exit code 0)
- **Web type-check** (`apps/web`: `npm.cmd run typecheck`): PASS (exit code 0)
- **API unit tests** (`services/api`: `npx.cmd jest src/modules/admin-academic-reports/tests/admin-academic-reports.spec.ts`): PASS (1 suite, 5/5 tests passed)
- **Focused Web unit tests** (`apps/web`: `npx.cmd vitest run tests/admin-academic-reports.test.ts tests/api.test.ts`): PASS (2 files, 9/9 tests passed)
- **Full Web unit tests** (`apps/web`: `npm.cmd test`): PASS (46 passed, 1 skipped [`tests/apiUrl.live.test.ts`]; 489 passed, 2 skipped)
- **API build** (`services/api`: `npm.cmd run build`): PASS (exit code 0)
- **Web build** (`apps/web`: `npm.cmd run build`): PASS (exit code 0)

## 5. API & Production Verification Status

- **Backend unit/controller verification**: `AdminAcademicReportsService & Controller` unit suite verified RBAC (`SUPER_ADMIN`, `ACADEMIC_ADMIN`, `OPERATIONS_ADMIN`, `PLATFORM_ADMIN` + `report.view`), zero-denominator overview metrics, at-risk rules, tutor sample disclosures, and export audit logging.
- **Production verification** (`https://online-global-education-web.vercel.app/admin/academic-reports`): **NOT TESTED** (changes are local/uncommitted per micro-sprint stop condition; no deployment performed and no authenticated production admin session used).
