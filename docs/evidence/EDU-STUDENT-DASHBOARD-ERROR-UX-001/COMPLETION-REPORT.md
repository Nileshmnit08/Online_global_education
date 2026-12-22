# EDU-STUDENT-DASHBOARD-ERROR-UX-001 — Completion Report

**Sprint ID:** `EDU-STUDENT-DASHBOARD-ERROR-UX-001`  
**Date:** 2026-12-22  
**Branch:** `main` (Starting commit `cba46a0`) — All pre-existing uncommitted changes preserved untouched.

---

## 1. Root-Cause Findings
1. **Loud Red Error Boxes for Transient Failures:** `ErrorState` (`apps/web/src/components/ui.tsx`) rendered `Notice tone="error"` (`border-red-200 bg-red-50`, `AlertTriangle`, `"Could not load this"`) for every failure including `TIMEOUT`, `NETWORK`, and `DATABASE_UNAVAILABLE` (503).
2. **Database/Technical Jargon Exposed in UI:** `apps/web/src/lib/api.ts` mapped `DATABASE_UNAVAILABLE` (including `P2024` pool exhaustion) to `"Our database is temporarily unavailable. Please try again in a few minutes."`, alarming students.
3. **Previously Loaded Data Destroyed on Refresh Failure:** `Query<T>` (`apps/web/src/components/query.tsx`) checked `if (query.isError)` before `if (query.data !== undefined)`, wiping valid cached card data whenever a background or manual refetch failed. `AcademicProgressCard`, `AssignmentsExamsCard`, and `RecentActivityCard` had the same issue.
4. **No Retry for Timeouts / No Exponential Backoff / No Offline Recovery:** `Providers` (`apps/web/src/app/providers.tsx`) skipped retry on `TIMEOUT`, had no exponential backoff with jitter or `Retry-After` handling, and had no `online`/`offline` reconnection recovery.
5. **Missing `AbortSignal` Forwarding & Header Retry:** `useCourseSubjects` (`useQueries`) and `useTutors()` did not forward `signal` to `api()`; `StudentDashboardHeader` lacked a retry button on `overview.isError`.
6. **Missing `requestId` Correlation:** `GlobalExceptionFilter` and `ResponseEnvelopeInterceptor` returned `requestId: null` when `x-request-id` header was absent.

---

## 2. Files Modified / Created
- **Frontend:**
  - `apps/web/src/lib/errors.ts` (new): `classifyError`, `isRetryableError`, `retryDelayMs`
  - `apps/web/src/lib/api.ts`: `retryAfterMs` parsing from `Retry-After` header
  - `apps/web/src/app/providers.tsx`: `retry` (max 2 for retryable errors only) + `retryDelayMs`
  - `apps/web/src/hooks/useNetworkRecovery.ts` (new): `online`/`offline` listener with cleanup & safe refetch of eligible failed queries
  - `apps/web/src/components/ui.tsx`: calm `ErrorState` (soft blue/neutral, never retries 403, `Sign in again` on 401, `Retrying…` state) & `StaleBanner`
  - `apps/web/src/components/query.tsx`: preserves `query.data` with `StaleBanner` on refresh error, supports tailored `loading` skeletons, and `SlowLoadingNotice` (>5s)
  - `apps/web/src/components/student/dashboard/StudentComposition.tsx`: offline banner + `useNetworkRecovery`
  - `apps/web/src/components/student/dashboard/StudentDashboardHeader.tsx`: calm error message + `Refresh` button
  - `apps/web/src/components/student/dashboard/cards.tsx`: tailored skeletons (`ListSkeleton`, `CoursesSkeleton`, `AttendanceSkeleton`) + stale-data preservation on multi-source cards
  - `apps/web/src/hooks/student.ts` & `apps/web/src/hooks/discovery.ts`: forward `signal` to `api()`
  - `apps/web/src/i18n/messages/{en,hi,es,fr,de}.ts`: localized `errors.*` keys
  - `apps/web/tests/errors.test.ts` (new), `apps/web/e2e/dashboard.spec.ts` (updated message), `apps/web/e2e/dashboard-error-resilience.spec.ts` (new)
- **Backend:**
  - `services/api/src/common/filters/global-exception.filter.ts`: `randomUUID()` correlation `requestId` + `x-request-id` header (guarded `setHeader`)
  - `services/api/src/common/interceptors/response-envelope.interceptor.ts`: `randomUUID()` correlation `requestId` + `x-request-id` header

---

## 3. Verification & Acceptance Status

| Check / Requirement | Status | Evidence |
|---|---|---|
| Mandatory Standards Reviewed (`EDU-ENGINEERING-STANDARD-001.md`, `EDU-ENGINEERING-QA-002.md`, `technical-standards.md`, `0002-api-communication-standards.md`) | **PASS** | Read before implementation |
| `@edu/web` Typecheck (`tsc --noEmit`) | **PASS** | `0` errors |
| `@edu/web` Vitest (`vitest run`) | **PASS** | `65/66` files, `616/618` tests passed (`errors.test.ts` 5/5, `i18n.test.ts` 35/35, `apiUrl.test.ts` 12/12, `api.test.ts` 5/5; 2 live-env tests skipped) |
| `@edu/web` Production Build (`next build`) | **PASS** | Compiled cleanly, 114 routes built |
| `@edu/api` Typecheck & `global-exception.filter.spec.ts` | **PASS** | `tsc --noEmit` 0 errors; `3/3` filter tests passed |
| Playwright E2E (`dashboard-error-resilience.spec.ts`) | **NOT TESTED** | Port `3001` `EADDRINUSE` in Windows sandbox (`task-318`); spec authored and typechecked |
| Lint | **BLOCKED** | No ESLint config in repo (`EDU-ENGINEERING-STANDARD-001` Gap G-1) |
