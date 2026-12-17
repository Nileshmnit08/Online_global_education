# EDU-ADMIN-COMMUNICATIONS-PERF-001 — Evidence, Audit & Performance Report

## 1. Root Cause & Before/After Request URLs

- `apps/web/src/lib/api.ts` sets `const BASE = '/api/v1'` and prepends it to every `path` passed to `api()` and `useApi()`.
- `services/api/src/main.ts` has no global prefix; `AdminCommunicationsController` is mounted at `@Controller('api/v1/admin/communications')`, and `AdminAnnouncementsController` is mounted at `@Controller('api/v1/admin/announcements')`.
- `AdminCommunicationsCenter.tsx` (8 endpoints) and `AdminAnnouncementComposer.tsx` (3 endpoints) passed `/api/v1/...`, causing `/api/v1/api/v1/...` 404 errors.
- Two additional contract mismatches were uncovered during the audit:
  1. `GET /api/v1/admin/communications/delivery-reports` returns `{ attempts, unsent }` (via `NotificationMonitorService.failures()`), whereas `AdminCommunicationsCenter.tsx` expected `{ failedDeliveries }` with `attemptNumber`, `failureReason`, `attemptedAt`.
  2. `GET /api/v1/admin/announcements/audience` returns `{ recipients }`, whereas `AdminAnnouncementComposer.tsx` read `audience.data?.recipientCount`.

| Tab / Action | Before | After |
|---|---|---|
| Overview | `GET /api/v1/api/v1/admin/communications/summary` | `GET /api/v1/admin/communications/summary` |
| Notifications | `GET /api/v1/api/v1/admin/communications/notifications?page=1&pageSize=20` | `GET /api/v1/admin/communications/notifications?page=1&pageSize=20` |
| Messages | `GET /api/v1/api/v1/admin/communications/messages?page=1&pageSize=20` | `GET /api/v1/admin/communications/messages?page=1&pageSize=20` |
| Templates | `GET /api/v1/api/v1/admin/communications/templates` | `GET /api/v1/admin/communications/templates` |
| Delivery Reports | `GET /api/v1/api/v1/admin/communications/delivery-reports` | `GET /api/v1/admin/communications/delivery-reports` |
| Scheduled | `GET /api/v1/api/v1/admin/communications/scheduled` | `GET /api/v1/admin/communications/scheduled` |
| History | `GET /api/v1/api/v1/admin/communications/history?page=1&pageSize=20` | `GET /api/v1/admin/communications/history?page=1&pageSize=20` |
| Retry Failures | `POST /api/v1/api/v1/admin/communications/delivery-reports/retry` | `POST /api/v1/admin/communications/delivery-reports/retry` |
| Audience Count | `GET /api/v1/api/v1/admin/announcements/audience?targetType=...` | `GET /api/v1/admin/announcements/audience?targetType=...` |
| Create Announcement | `POST /api/v1/api/v1/admin/announcements` | `POST /api/v1/admin/announcements` |
| Publish Announcement | `POST /api/v1/api/v1/admin/announcements/:id/publish` | `POST /api/v1/admin/announcements/:id/publish` |
| Cancel Scheduled | `POST /api/v1/api/v1/admin/announcements/:id/cancel` | `POST /api/v1/admin/announcements/:id/cancel` |

## 2. Database & Backend Query Findings

- **`getSummary()`**: Runs 4 queries in `Promise.all` (`NotificationMonitorService.stats()` + 3 `count` queries). All aggregated via `count` / `groupBy`; no N+1 queries.
- **`listNotifications()`**: Runs `count` + `findMany` in `Promise.all` with `skip` / `take: pageSize` (default 20) and `deliveryAttempts: { take: 1, orderBy: { attemptNumber: 'desc' } }`. No N+1 queries.
- **`listMessages()` / `listScheduled()` / `listHistory()`**: Runs `count` + `findMany` in `Promise.all` with `skip` / `take: pageSize`, followed by a single batched `notification.groupBy` (`sourceRecordId: { in: ids }`). No N+1 queries.
- **`getDeliveryReports()`**: Bounded to `take: 100` failed/dead-letter attempts.

## 3. Performance Baseline vs After Optimization (Local Code & Test Verification)

| Dimension | Baseline (Before) | After Optimization |
|---|---|---|
| API Request Status | 100% 404 (`Cannot GET /api/v1/api/v1/...`) | Single `/api/v1/...` prefix |
| Search Input | 1 API request per keystroke | Debounced 350ms via `useDebounced` |
| Tab Switching Refetches | Refetched on every mount (`staleTime: 0`) | `staleTime` (30s summary, 60s templates, 15s delivery-reports) |
| Pagination / Filter Transitions | Table dropped to loading spinner | `keepPrevious: true` preserves previous page rows + Previous/Next buttons added |
| Duplicate Action Clicks | Possible if double-clicked | Guarded by `if (busy) return;` + disabled button state |
| Browser Core Web Vitals (LCP/INP/CLS) & Production | Not measured in live browser | **NOT TESTED** (not deployed; no authenticated browser session) |

## 4. Test & Build Evidence

- API type-check (`services/api`: `npx.cmd tsc --noEmit`): **PASS**
- Web type-check (`apps/web`: `npm.cmd run typecheck`): **PASS**
- API unit tests (`admin-communications.spec.ts`): **PASS** (5/5)
- Web communications + regression tests (`admin-communications.test.ts`, `admin-academic-reports.test.ts`, `admin-tutors.test.ts`, `admin-students.test.ts`, `api.test.ts`): **PASS** (15/15)
- Web full unit suite (`npm.cmd test`): **PASS** (46 files / 492 tests passed; 1 file / 2 skipped [`apiUrl.live.test.ts`])
- API build (`services/api`: `npm.cmd run build`): **PASS**
