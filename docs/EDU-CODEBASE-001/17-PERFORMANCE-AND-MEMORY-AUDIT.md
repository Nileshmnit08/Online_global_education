# 17 — Performance & Memory Audit

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Frontend Performance & Memory Findings (`apps/web`)

- **Event Listeners (Verified Safe):** All 13 `addEventListener` sites pair with `removeEventListener` in `useEffect` cleanup or use `{ once: true }` / `AbortSignal`.
- **Timers & Polling (Verified Safe):** `setInterval` (`hooks/exam.ts`, `ExamPlayer.tsx`) and `setTimeout` (`session.tsx`, `useDebounced.ts`, `wizard.tsx`, etc.) are cleaned up on unmount; React Query polling (`refetchInterval` 30s–60s) stops when components unmount.
- **`AbortController` Cleanup:**
  - Centralized `api()` combines caller `signal` with a 25s timeout via `AbortSignal.any`.
  - `AiAssistant` (`components/tutor/course/ai/assistant.tsx`) aborts in-flight requests on unmount.
  - **Confirmed Minor Leak Risk:** `apps/web/src/components/tutor/course/materials.tsx` holds `abortRef.current` for XHR binary uploads (`apiUploadBinary`) without a `useEffect` unmount abort cleanup.
- **WebRTC / Media Streams:** **None present** (no `getUserMedia`, `RTCPeerConnection`, or `MediaStream` in repo).
- **Waterfalls & Caching:**
  - `ParentDashboard` (`parent/dashboard/page.tsx`) uses `?sections=overview,upcomingActivities`, lazy-on-expand `usePanels()`, and `LazyWhenVisible` to avoid over-fetching.
  - **Confirmed Minor Waterfall:** `apps/web/src/app/(public)/register/page.tsx` awaits `createAccount(...)` sequentially before `saveProfile(...)` because `RegisterDto` does not accept name fields.

---

## 2. Backend & Database Performance Findings (`services/api`)

- **Confirmed N+1 Query Risk:** `ParentsService.listLinkedChildren` (`services/api/src/modules/parents/parents.service.ts`) queries profile, permissions, and enrolments per child inside `Promise.all`.
- **Confirmed Missing Indexes (85 FK Columns):** 85 Prisma `@relation` foreign-key columns in `schema.prisma` lack a leading `@@index` or `@unique` (e.g., `UserRole.userId`, `UserSession.userId`, `AssignmentSubmission.assignmentId`, `ExaminationAttempt.examinationId`, `LiveClassParticipant.liveClassId`). `0036_perf002_foreign_key_indexes.PROPOSED.sql` exists in `docs/evidence/EDU-PERF-002/` but is not yet in `infra/database/migrations/`.
- **Confirmed Test Teardown Leak:** Jest run (`services/api`) emitted `A worker process has failed to exit gracefully and has been force exited`, indicating an unclosed timer or handle in one or more test suites.
- **In-Memory Map Growth:** `IdentityService` caps its in-memory login failure map at `10,000` keys; `MockStorageAdapter` stores uploaded blobs in an unbounded in-memory `Map` (dev/test only).
