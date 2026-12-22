# EDU-ADMIN-USERS-001 — Users & Roles Audit Report

**Project:** Global Online Education
**Route:** `/admin/users` (`apps/web/src/app/admin/[section]/page.tsx`)
**Date:** 2026-12-17
**Mode:** Audit only. No code, database or Git changes were made while auditing. The repository's existing uncommitted work was left alone.

---

## 0. Scope, method and honesty about measurements

- **Branch / state:** `main`, in step with `origin/main` (`08ec35a`). Pre-existing uncommitted files (`seed-rbac-roles.sql`, `bootstrap-admin.ts` + spec, earlier reports, `SMTP-CONFIG-TEMPLATE.txt`) were preserved.
- **Code read:** the seven tab components, their backend controllers/services/repositories/DTOs, the global guards, `apps/web/src/lib/api.ts`, `components/query.tsx`.
- **Measured:** request counts and sequences, and UI behaviour, by running the built web app in Edge under Playwright with a **mocked API** (no database, no live data). Raw numbers below are real measurements of that run.
- **Not measured (and not invented):** server response times, response payload bytes and database query plans. There is no local PostgreSQL, and a live measurement needs your admin session. These are marked **NOT MEASURED** and replaced by static findings.

### What is architecturally good (verified, keep as is)

| Area | Evidence |
| --- | --- |
| Every API route is authenticated by default | Global guards `ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`, `PermissionGuard`, `PolicyGuard` (`services/api/src/app.module.ts:90-94`) |
| Users tab server paging, validation | `SearchUsersQueryDto` `limit` 1–100 (`users/dto/users.dto.ts:177-183`); one grouped last-login query, no N+1 (`users.repository.ts:181-186`) |
| Role-escalation protection | `assertMayManage` (`authorization/account-access.ts:10`); self-change blocks; last-Super-Admin guard (`account-admin.service.ts:299-311`); bulk cap 100 (`account-admin.dto.ts:81`) |
| Audit trail for account status / role / bulk changes | `recordAuditLog` (`users.service.ts:210`, `account-admin.service.ts:362`) |
| CSV formula-injection guard | `csvCell` (`account-admin.service.ts:15-19`) |
| Friendly errors, 15 s timeout, abort support, one-time token refresh | `apps/web/src/lib/api.ts:42-98` — **used by the Users tab, bypassed by the six tutor tabs** |

---

## 1. Findings

### CRITICAL

**C1 — Reject, Suspend and Approve fire on one click with a fake reason (REPRODUCED).**
`AdminTutorVerificationConsole.tsx:46-53, 94-114`; same pattern in `AdminTutorServicesQueue.tsx:37-44`, `AdminTutorPublicationQueue.tsx:42-49`, `AdminLeaveManagement.tsx:40-47`, `AdminModerationQueue.tsx:40-55`, `AdminReviewModerationQueue.tsx:40-46`.
Measured: one click on *Reject* sent `POST /admin/tutors/<id>/reject` with body `{"reviewNotes":"Action reject from Admin Console"}` immediately — no confirmation, no reason. That text is stored as the reviewer's note in the verification history, so the audit trail records no real reason. The server accepts it because `reviewNotes` is optional (`tutors/dto/tutors.dto.ts:356-361`). *Restrict Conversation* (`AdminModerationQueue.tsx:49-55`) restricts a conversation on a single click.

**C2 — Server lets an admin decision move a tutor into any state (code-verified).**
`tutors.service.ts:618-714` (`approveTutor`, `rejectTutor`, `suspendTutor`, `requestAdditionalInformation`) call `repo.upsertProfile` unconditionally: a `DRAFT` profile that never submitted documents can be set to `APPROVED`; an `APPROVED` tutor can be "rejected"; `SUSPENDED` can be approved directly. A guarded transition helper (`updateMany ... where verificationStatus in from`) already exists at `tutors.repository.ts:80-91` and is not used. The profile update and the review row (`createVerificationReview`) are two separate writes, so a failure between them leaves a status change with no audit row. Two concurrent decisions are last-write-wins.

### HIGH

**H1 — Failures look like "no data" (REPRODUCED).** The six tab components ignore non-OK responses (`if (res.ok) {…}`, e.g. `AdminTutorVerificationConsole.tsx:36-39`) and never check the result of an action before reloading.
Measured: `GET /admin/tutors/applications` → 500 shows *"No tutor applications match this filter."*; `GET /admin/tutor-services` → 403 shows a title with a blank list. A failed Approve/Reject silently reloads the list as though it worked. Network loss and timeouts are not handled at all (no timeout, no message).

**H2 — False empty state while loading (REPRODUCED).** `applications.length === 0` renders "No tutor applications match this filter." from first paint (`:118-120`). Measured at 1.2 s into a slow request the panel already said so. No skeleton or loading state exists in any of the six tabs.

**H3 — Duplicate action requests (REPRODUCED).** No pending state or disabled buttons. Measured: a double-click on *Approve* sent **2 identical `POST …/approve`** plus 2 list reloads.

**H4 — Actions offered for the wrong status (REPRODUCED).** Every row shows Approve / Reject / Suspend regardless of status (measured on a `SUBMITTED` row: all three; the same applies to `APPROVED`, `REJECTED`, `SUSPENDED` rows). Only the Leave tab limits buttons to `PENDING` (`AdminLeaveManagement.tsx:63`).

**H5 — Lists are unbounded and over-fetch (code-verified; payload bytes NOT MEASURED).** All six admin list endpoints take only a `status` filter: `AdminTutorApplicationsQueryDto` (`tutors.dto.ts:349-354`), `AdminLeaveQueryDto` (`tutor-availability.dto.ts:236-241`), `AdminPublicationQueryDto`, `AdminReviewFilterDto`, `AdminServiceQueryDto`; the moderation list has none. Repositories use `findMany` with no `take`/`skip` (`tutors.repository.ts:93-103`, `tutor-reviews.repository.ts:94-112`, `tutor-services.repository.ts:33`, …). `listApplications` returns whole profile rows including `professionalBio` and every column (`mapProfile` spreads `row`, `tutors.repository.ts:308-311`) while the UI uses five fields. Cost grows linearly with the number of tutors.

**H6 — Counts and completion percentage cannot be trusted.** The verification tab shows no counts. `GET /admin/tutors/summary` (`tutors.controller.ts:232`, `admin-tutor-management.service.ts:97-118`) already returns per-status counts but the tab never calls it. `profileCompletionPercentage` shown in the list is a stored column that is only recomputed when the tutor opens their own onboarding page (`tutors.service.ts:98-101`), so the admin sees stale values. The `'Unnamed Tutor'` / `'No headline'` fallbacks (`:86, :88`) are shown for any `null`, including tutors who simply have not submitted yet.

**H7 — Inconsistent server-side access across the tabs (code-verified).** Verification allows `SUPER_ADMIN, PLATFORM_ADMIN, OPERATIONS_ADMIN, ACADEMIC_ADMIN, ACADEMIC_MANAGER` (`tutors.controller.ts:224`); services, publications, leave and reviews allow only `SUPER_ADMIN, PLATFORM_ADMIN, ACADEMIC_MANAGER` (`tutor-services.controller.ts:152`, `tutor-discovery.controller.ts:158`, `tutor-availability.controller.ts:155`, `tutor-reviews.controller.ts:~165`); message reports allow `SUPER_ADMIN, PLATFORM_ADMIN, SUPPORT_AGENT` (`tutor-communication.controller.ts:249`). None uses `@RequirePermissions`, so the seeded `tutor.manage`/`tutor.view` permissions do not gate these endpoints at all. `ACADEMIC_MANAGER` and `SUPPORT_AGENT` are not roles in `seed-rbac-roles.sql`. Result: an `OPERATIONS_ADMIN` or `ACADEMIC_ADMIN` sees all seven tabs but five return 403, which H1 renders as an empty list. This is a server-side authorization gap, not an over-grant: nobody gets more access than intended.

### MEDIUM

- **M1 — Tab is not in the URL.** `[section]/page.tsx:19` reads `?tab=` once; `setTab` (`:36`) never updates the address, so refresh, Back and shared links lose the tab.
- **M2 — Six tabs never cache (REPRODUCED).** Switching Users → Verification → Users → Verification → Users → Verification produced **3 identical** `GET /admin/tutors/applications`; the Users tab produced 0 on return (React Query, 30 s stale time, `providers.tsx:15`). No stale-while-revalidate, no invalidation.
- **M3 — No AbortController or cleanup (code + measured).** `useEffect` (`:42-44`) does not cancel, and depends on `statusFilter` while calling `loadApplications` (missing dependency). Changing the filter six times sent six un-cancelled requests; whichever answers last wins, so a slow earlier response can overwrite the newer filter's rows.
- **M4 — Rows lack identity and context.** Leave rows show dates and status but not which tutor (`AdminLeaveManagement.tsx:52-62`); review rows show no tutor or reviewer; report rows show no conversation or tutor; service rows show no tutor. Admins cannot tell what they are acting on. Resolve uses the hard-coded note `'Reviewed and resolved'` (`AdminModerationQueue.tsx:44`).
- **M5 — Raw enums shown to users.** `Status: SUBMITTED · Completion: 41%` (measured), `{serviceType} · {publicationStatus}`.
- **M6 — Users tab:** (a) the table is replaced by the loading state on every page/filter change because `useApi` is called without `keepPrevious` (`accounts.tsx:53`); (b) no page-size selector (measured: 0) — fixed `PAGE_SIZE`; (c) `invalidateQueries()` with no key refetches every query (`accounts.tsx:62, 213, 267`); (d) name search matches first **or** last name only, so "Asha Rao" finds nothing (`users.repository.ts:158-166`).
- **M7 — Reason not enforced on the server for account deactivation.** The UI requires a reason (`accounts.tsx:359-362`), but `PATCH /admin/users/:id/status` accepts none (`users.service.ts:192-221`, reason optional); bulk suspend has no reason field in the UI (`accounts.tsx:127-138`).
- **M8 — Request waterfall in the per-tutor panel.** `AdminTutorVerificationPanel.tsx:72-74` fetches `/performance` and only then `/review` (it needs `tutorId` from the first). Two sequential round-trips for one screen.
- **M9 — Role change is two steps, not one transaction.** `account-admin.service.ts:268-276` assigns the new role then revokes the old; a failure between leaves two roles (safe direction: never zero; retry heals it).

### LOW

- **L1** — Export revokes the object URL synchronously after `click()` (`accounts.tsx:85`), which can cancel the download in some browsers.
- **L2** — `profile: true` loads every profile column for a page of users (`users.repository.ts:173`).
- **L3** — Role filter options are hard-coded in the component (`accounts.tsx:151`).
- **L4** — If the browser throttles the refresh timer in a hidden tab (`session.tsx:49-50`), the six tutor tabs, which use a raw `fetch` with the token from props, would 401 silently until the next render. The Users tab recovers through `api()`.

---

## 2. Network request inventory (measured, mocked API)

Shell requests present on every admin page and **not** part of these tabs: `GET /students/me/notifications/unread-count`, `GET /authorization/me`.

| Tab | Requests on initial mount | Duplicates | Pagination | Filter / search | Notes |
| --- | --- | --- | --- | --- | --- |
| Users | `GET /admin/users/summary`, `GET /admin/users?limit=26&offset=0` (parallel) | 0 | Yes (server, limit+1) | role, status, group, debounced search (typing "asha" → **1** request) | cached 30 s |
| Tutor verification | `GET /admin/tutors/applications` | 0 | **No** | status only | no counts call; refetches on every return |
| Services | `GET /admin/tutor-services` | 0 | **No** | none in UI | |
| Publications | `GET /admin/tutor-publications` | 0 | **No** | none in UI | |
| Reviews | `GET /admin/tutor-reviews` | 0 | **No** | none in UI | |
| Leave | `GET /admin/tutors/leave-requests` | 0 | **No** | none in UI | |
| Message reports | `GET /admin/tutor-communication/reports` | 0 | **No** | none in UI | |

Other measured sequences: filter changes → 6 requests, no cancellation; three tab round-trips → 3 identical refetches (verification) vs 0 (users); Approve double-click → 2 POST + 2 GET; Reject → 1 POST + 1 GET.
**Request duration and payload size: NOT MEASURED** (mock latency would be meaningless; live needs your session).

---

## 3. Memory and resources

| Check | Result |
| --- | --- |
| `useEffect` cleanup / AbortController in the 6 tutor tabs | **FAIL** — none (M3) |
| Users tab debounce timer | **PASS** — cleared on change (`accounts.tsx:41-44`) |
| Event listeners, polling, intervals, subscriptions in these tabs | **PASS / N/A** — none exist, so there is nothing to suspend when the tab is hidden |
| Object URL cleanup | **PASS with caveat** — revoked, but too early (L1) |
| Unbounded arrays | **FAIL (server-driven)** — six lists are unbounded (H5) |
| Re-render loops | **PASS** — no repeated fetching observed on mount (0 duplicates) |
| Heap measurement | **NOT MEASURED** — no leak found by inspection; no heap snapshot taken |

---

## 4. Functional audit

| Item | Result |
| --- | --- |
| Verification filters All / Submitted / Under Review / Approved / Rejected / Suspended send the right `status` parameter | **PASS** (measured) |
| Correct counts per filter | **FAIL** — none shown (H6) |
| Completion percentage | **FAIL** — stale stored value (H6) |
| Headline fallback | **FAIL** — `No headline`/`Unnamed Tutor` for any null (H6) |
| Approve / Reject / Suspend: confirmation | **FAIL** (C1) |
| Reject / Suspend: mandatory reason (UI and server) | **FAIL** (C1) |
| Pending states, double-click protection | **FAIL** (H3) |
| Optimistic update and rollback | **NOT IMPLEMENTED** — list is simply reloaded |
| Persistence in the database | **PASS (code)** — status and a verification-review row are written; not atomic (C2) |
| Audit event | **PARTIAL** — stored as a verification review with a fake note (C1); status transitions unguarded (C2) |
| Users: list, filters, pagination, details, create, edit, activate/deactivate, role change, bulk, export | **PASS (code + existing tests)**; refinements M6, M7 |
| Other tabs: CRUD / search / filter / pagination | **Supported by backend:** approve/reject/suspend, publish/hide/reject, approve/reject leave, resolve/restrict. **Not supported:** pagination, search (report as missing backend contract, section 6) |

---

## 5. UX and error handling

- **Raw endpoint paths / stack traces in the UI:** none found in the six tabs (they show nothing on error — see H1). The Users tab maps errors to friendly text (`api.ts:73-85`) and the existing test confirms the server message is not shown (`e2e/admin-accounts.spec.ts:58-60`).
- Loading / skeletons: **FAIL** in six tabs (H2); Users tab shows a generic loading state, not a skeleton, and flashes it on paging (M6a).
- Timeout / retry: **FAIL** in six tabs (raw `fetch`, no timeout, no retry button). Users tab: 15 s timeout and *Retry* via `ErrorState` (`query.tsx:30`).
- Empty states: present but shown wrongly (H1, H2).
- Offline / slow network: **FAIL** in six tabs.

## 6. Security

| Check | Result |
| --- | --- |
| Server-side authentication on every endpoint | **PASS** (global guards) |
| Server-side RBAC on mutations | **PASS** for Users; **PARTIAL** for tutor tabs (role lists only, inconsistent — H7) |
| Role escalation | **PASS** — `assertMayManage` on create, update, status, role, bulk; self-change blocked |
| Object-level authorization / IDOR | **PASS** — `ParseUUIDPipe` everywhere, platform-wide admin scope by design; tutors cannot approve themselves (`tutors.service.ts:620`) |
| Unauthorized tutor approval | **PARTIAL** — only authorised roles can approve, but any state can be approved (C2) |
| Input validation | **PASS** (DTOs, length limits); reasons not required (C1, M7) |
| Audit log integrity | **PARTIAL** (C1, C2) |
| Sensitive data in responses | **PASS** for Users (field-by-field, no hash); tutor list returns whole profile rows (H5) |
| Session expiry / logout | **PASS** — proactive refresh (`session.tsx:49`), 401 handled in `api()` |

## 7. Missing backend contracts (not to be invented client-side)

1. Pagination (`limit`/`offset` or cursor) and total count on the six tutor list endpoints.
2. Search by tutor name/email on those endpoints, and tutor identity (name) on leave, review, service and report rows.
3. A state-transition guard and atomic status + review write for tutor decisions (C2).
4. Required `reviewNotes` for reject and suspend (and for reopen / request-information).
5. `@RequirePermissions` on the tutor admin controllers, and a decision on `ACADEMIC_MANAGER` / `SUPPORT_AGENT`.
6. A "completion percentage computed at read time" for the admin list.

## 8. Tests

| Test | Result |
| --- | --- |
| Backend focused suites (tutors, users, account-admin, authorization) | **PASS** — 19 suites / 50 tests; 5 suites skipped (need a throwaway database) |
| Web unit tests (`vitest run`) | **PASS** — 450 passed, 2 skipped |
| Web typecheck (`tsc --noEmit`) | **PASS** — exit 0 |
| Web production build | **PASS** |
| Playwright baseline measurement (Edge, mocked API) | **PASS** — 12 measurement scenarios ran; they documented the defects above |
| Existing Playwright: `e2e/admin-accounts.spec.ts` | **NOT RE-RUN** in this audit |
| Playwright for all seven tabs, every tutor status, actions, slow/failed network, console errors, responsive | **NOT WRITTEN YET** — scenarios are listed in section 9 |
| Live-site measurement and live destructive tests | **NOT TESTED** — require your admin session and test records; never against real data |

## 9. Playwright scenarios to implement (staging/mocked, test accounts only)

All seven tabs mount and show data · verification: each of the six filters sends the right query and shows the right count · Approve / Reject / Suspend: confirmation appears, Reject/Suspend need a reason, pending state, double-click sends one request, optimistic update and rollback on a 4xx/5xx · actions hidden for statuses where they do not apply · search and paging on Users and (once supported) on the tutor lists · 500, 403, timeout and offline show friendly text with a working Retry and never raw paths · slow network shows a skeleton, not an empty state · no `console.error`, no failed requests · 390 px and 1280 px layouts.

## 10. Recommended fixes, in priority order

1. **C2** Guard tutor decisions server-side (allowed from-states, atomic status + review write) and **C1** require a reason for reject and suspend (server DTO + UI).
2. **H1–H4** Rebuild the six tab components on the existing React Query layer: friendly errors, retry, skeletons, confirmation + reason dialogs, pending/disabled buttons, status-aware actions.
3. **H6** Show per-status counts from `/admin/tutors/summary`; compute completion at read time; show an honest "not provided" for missing headline/name.
4. **H5** Add server pagination and a slim list projection to the tutor list endpoints (verification first).
5. **H7** Align role lists and add `@RequirePermissions`.
6. **M1–M3** Put the tab in the URL; cache and abort via React Query.
7. **M4–M9, L1–L4** Row identity, enum labels, Users-tab polish, server reason for deactivation.
