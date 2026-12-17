# EDU-TUTOR-ASSIGNMENTS-PERFORMANCE-E2E-001 — Completion Report

**Module:** Tutor – Assignments (`/tutor/assignments/new`)  
**Branch:** `main` (`0d57086`, all pre-existing uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Engineering Preflight & Standards
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing from the repository (**BLOCKED** as missing files; followed [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md)).
- **Git Preflight:** Branch `main`, commit `0d57086`, all unrelated uncommitted work preserved.

---

## 2. Root-Cause Performance Investigation

### Request Lifecycle Trace
`Browser (/tutor/assignments/new)` → `api.ts (send)` → `Next.js Rewrite (/api/v1/:path*)` → `JwtAuthGuard (JwtStrategy.validate)` → `RolesGuard` → `TutorAssignmentsController.options` → `TutorAssignmentsService.options` → `Prisma` → `PostgreSQL (Supabase ap-northeast-1)` → `Response`

### Confirmed Findings
1. **Timeout Origin (`apps/web/src/lib/api.ts`):**
   - The error **"Could not load this — The server took too long to respond."** is produced by `AbortSignal.timeout(REQUEST_TIMEOUT_MS)` (`REQUEST_TIMEOUT_MS = 15_000` ms) throwing `TimeoutError` → `ApiError(..., 0, 'TIMEOUT')`.
   - `apps/web/src/app/providers.tsx` explicitly skips automatic React Query retries when `error.code === 'TIMEOUT'`.
2. **Sequential Backend DB Round Trips (`services/api/src/modules/assignments/tutor-assignments.service.ts`):**
   - `GET /api/v1/tutors/me/assignments/options` previously executed **6 sequential DB round trips** per request:
     1. `JwtStrategy.validate` → `findAuthContext`
     2. `tutorCourseIds` (3-way `UNION` raw SQL)
     3. `tutorProfile.findUnique` (with full `include: { subjectExpertise: true }`)
     4. `course.findMany`
     5. `studentCourseEnrolment.groupBy`
     6. `subject.findMany`
   - Combined with Vercel serverless cold start (`health` warm TTFB measured at `1.308s`; unauthenticated `options` `401` TTFB `0.372s` direct / `0.452s` via Next.js proxy) and cross-region Supabase pooler latency, cold-start + sequential queries could exceed the 15s client abort budget.
   - `eligibleStudents()` fetched all `userProfile` columns without `select` and had no result bound.
   - `overview()` ran `course.findMany` sequentially after `submissions` and scanned `submissions.filter(...)` in O(A × S) time.
3. **Frontend Loading & Retry Gaps (`apps/web/src/components/tutor/assignments/wizard.tsx`):**
   - Used `refetchOnMount: 'always'`, bypassing React Query's 30s `staleTime` and forcing redundant `/options` fetches on navigation.
   - Step 4 `students.isError` used `<Problem />` with no section-level retry button.
   - Retrying `Assign Now` after a `POST /assignments/:id/publish` failure would re-run `POST /assignments`, risking duplicate draft creation.

---

## 3. Changes Implemented
- [tutor-assignments.service.ts](file:///d:/Online_Global_Tution/services/api/src/modules/assignments/tutor-assignments.service.ts):
  - Parallelized `tutorCourseIds` + `tutorProfile.findUnique` (with selective `select`) in `options()`.
  - Parallelized `course.findMany` + `studentCourseEnrolment.groupBy` in `options()`.
  - Added selective `select` on `subject.findMany` and `userProfile.findMany`, and bounded `eligibleStudents()` with `limit` (clamped `1..200`, default `200`).
  - Parallelized `assignment.findMany` + `course.findMany` in `overview()` and replaced O(A × S) submission scanning with a single-pass `Map`.
- [api.ts](file:///d:/Online_Global_Tution/apps/web/src/lib/api.ts):
  - Increased `REQUEST_TIMEOUT_MS` from `15_000` to `25_000` ms to accommodate serverless cold starts while keeping requests bounded.
- [wizard.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/assignments/wizard.tsx):
  - Removed `refetchOnMount: 'always'` on `/tutors/me/assignments/options`.
  - Added structured **Create Assignment** loading header, bounded manual retry (`retryCount >= 3`, disabled while `options.isFetching`), section-level `ErrorState` with `students.refetch()` on Step 4 (preserving all form inputs), double-click `if (!save.isPending)` guards, `Number.isFinite(maxMarks)` validation, and `createdDraftId` reuse so publish retries never create duplicate assignments.
- [tutor-assignments.spec.ts](file:///d:/Online_Global_Tution/services/api/src/modules/assignments/tests/tutor-assignments.spec.ts) & [tutor-assignments-create.test.ts](file:///d:/Online_Global_Tution/apps/web/tests/tutor-assignments-create.test.ts):
  - Added unit tests for `options()`, bounded `eligibleStudents()`, 25s timeout, bounded retry, section-level student retry, and idempotent `createdDraftId`.

---

## 4. Verification & Regression Status

| Check | Status | Details |
|---|---|---|
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** | Exit code 0 |
| API Assignments Tests (`services/api`: `npx.cmd jest src/modules/assignments`) | **PASS** | `5 passed, 2 skipped` of 7 suites; `27 passed, 38 skipped` of 65 tests (2 DB-dependent suites skipped) |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Exit code 0 |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | `55 passed \| 1 skipped` of 56 files; `536 passed \| 2 skipped` of 538 tests |
| Web Production Build (`apps/web`: `npm.cmd run build`) | **PASS** | Next.js 16.5.1 Turbopack build exit code 0 |
| Standalone Subject Homework | **BLOCKED** | Requires approved DB migration (`Assignment.courseId` nullable) |
| Live Authenticated E2E / Load / Memory Profiling in Production Browser | **NOT TESTED** | Local `services/api/.env` DB password is invalid (`EDU-DB-CONNECTION-FIX-01`) and no authenticated tutor session/Playwright run against live prod was executed |
