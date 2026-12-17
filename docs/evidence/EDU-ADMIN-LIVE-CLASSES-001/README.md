# EDU-ADMIN-LIVE-CLASSES-001 — Architecture Audit, Lifecycle & Evidence

## 1. Existing Architecture Audit

### Database (`services/api/prisma/schema.prisma`)
- `LiveClass` (`live_classes`): `id`, `courseId`, `tutorId`, `title`, `description`, `startAt`, `endAt`, `timezone`, `providerCode`, `meetingUrl`, `status` (`SCHEDULED` | `COMPLETED` | `CANCELLED`), `cancellationReason`, `createdBy`, `createdAt`, `updatedAt`.
- `LiveClassParticipant` (`live_class_participants`): `id`, `liveClassId`, `userId`, `participantRole`, `status` (`INVITED`, etc.). No real-time `joinedAt`/`leftAt`/`lastHeartbeatAt` columns.
- `LiveClassEvent` (`live_class_events`): `id`, `liveClassId`, `actorUserId`, `eventType`, `previousStartAt`, `previousEndAt`, `newStartAt`, `newEndAt`, `reason`, `createdAt`.

### Backend (`services/api/src/modules/classes/`)
- `AdminClassesController` (`@Controller('api/v1/admin/classes')`, `@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN')`):
  - `GET /api/v1/admin/classes/summary`
  - `GET /api/v1/admin/classes/filters`
  - `GET /api/v1/admin/classes` (paginated, filterable by `tab`, `q`, `courseId`, `tutorId`, `from`, `to`, `timezone`)
  - `GET /api/v1/admin/classes/:id` (detail + `history` event timeline)
  - `POST /api/v1/admin/classes/:id/cancel` (audited in `LiveClassEvent`)
- **Verified Gaps (Documented, Not Invented):**
  1. **No WebSocket / Real-Time Presence Server:** No `WebSocketGateway` or heartbeat service exists in `services/api/src`. `LiveClass.inProgress` is derived from the scheduled time window (`startAt <= now < endAt` and `status === 'SCHEDULED'`).
  2. **No Built-In WebRTC Video Server:** As disclosed in `apps/web/src/components/live-classes.tsx` (line 215), built-in WebRTC video/audio is not configured; classes use external/configured `meetingUrl` links.
  3. **No Live Room Force-Terminate Endpoint:** `AdminClassesController` supports `cancel` (for `SCHEDULED` classes with an audited reason) but has no separate live-room termination endpoint.

## 2. Memory & Lifecycle Safety

- Zero `setInterval`, `window` event listeners, WebSocket subscriptions, or WebRTC/video imports (`RTCPeerConnection`, `getUserMedia`) in `AdminLiveClassesDashboard.tsx`.
- Uses `@tanstack/react-query` (`useApi`) with `refetchInterval: 30_000` (automatically paused when document is hidden and cleaned up on unmount) and `AbortSignal` cancellation in `api()`.
- Session details (`GET /api/v1/admin/classes/:id`) are lazy-loaded only on explicit `Inspect` click.
- **40-Cycle Live Browser Heap / Detached DOM Profiling:** **NOT TESTED** (no authenticated browser session against a running server; static lifecycle assertions verified in `apps/web/tests/admin-live-classes.test.ts`).

## 3. Test & Build Evidence

- API type-check (`tsc --noEmit`): **PASS**
- Web type-check (`npm.cmd run typecheck`): **PASS**
- API admin classes unit/RBAC tests (`admin-classes.spec.ts`): **PASS** (3/3)
- Web live-classes + regression tests (`admin-live-classes.test.ts`, `classes.test.ts`, `api.test.ts`): **PASS** (18/18)
- Full web unit test suite (`npm.cmd test`): **PASS**
- API & Web builds (`npm.cmd run build`): **PASS**
