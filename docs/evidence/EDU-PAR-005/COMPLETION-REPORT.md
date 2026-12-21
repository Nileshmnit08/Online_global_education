# EDU-PAR-005 – Parent Dashboard: Collapsible Panels, Lazy Loading, Performance

Date: 2026-12-21 · **Nothing committed, pushed or deployed. No migration. No backend change.**

## 1. Engineering gate and waiver
- `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` do **not exist** (checked at sprint start). Work stopped and a waiver
  was requested; the owner approved it **for EDU-PAR-005 only**. Standards used instead: `docs/architecture/technical-standards.md`, `docs/adr/0002-api-communication-standards.md`.

## 2. Repository baseline
`main` @ `86bb013`, dirty working tree (≈80 pre-existing entries plus the earlier EDU-STUDENT-DASHBOARD-UI-001 work, all preserved). Deployed web/API
versions: **not inspected** (no deployment access in this sprint). Existing code reviewed: `app/parent/dashboard/page.tsx`, `components/parent/*`, `lib/parentDashboard.ts`,
`useApi` (TanStack Query, key `[userId, path]`, abort signal), parent API contracts in `services/api/src/modules/parents`.

## 3. What changed
| File | Change |
|---|---|
| `components/parent/panel-card.tsx` (new) | `PanelCard` (title button in the heading, summary, chevron, `aria-expanded`/`aria-controls`) and `usePanels` (one open at a time; "ever opened" set) |
| `components/parent/panels.tsx` (new) | Six panels; each body exists only while open |
| `components/lazy.tsx` (new) | `LazyWhenVisible`: mounts children only after scroll (IntersectionObserver, released after use) |
| `lib/parentDashboard.ts` | Pure summary rules (`progressSummary`, `attendanceSummary`, `learningSummary`, `notificationsSummary`) |
| `app/parent/dashboard/page.tsx` | `Panels` + `ChildDetails` (the sections below the family now sit behind `LazyWhenVisible`) |
| `components/parent/dashboard.tsx` | `useChildReportCard(child, enabled)` with a 2‑minute `staleTime` instead of refetch-on-every-mount; removed the old always-open cards (nothing else used them). `DashCard` kept: the student dashboard uses it |
| `components/parent/academic-record.tsx` | `useParentInbox(enabled)` shared by the Notifications panel and Announcements (2‑minute reuse) |
| `components/parent/family-dashboard.module.css` | Welcome card keeps its own height when a panel opens (1 line) |
| tests | `e2e/parent-dashboard-panels.spec.ts` (new, 27), `e2e/parent-dashboard-perf.spec.ts` (new, measurement), `e2e/support/parent-mock.ts` (mock moved out of `parent-dashboard.spec.ts`, +latency option, +helpers), `tests/parentPanels.test.ts` (6 unit), `e2e/parent-dashboard.spec.ts` (adapted, see §9) |

Unchanged on purpose: family illustration, disc, connector lines (7 paths), header card, quick navigation, brand, bell, the ten sections under the composition (same components).

## 4. Behaviour (design decisions)
- All six panels (Academic progress, Learning information, Notifications, Attendance, Fees & payments, Messages) load **minimized**: icon, title, one summary, chevron.
- Summaries use only what is known without extra requests: **Learning information** → active course count (from the existing dashboard answer); **Notifications** → real unread count
  (existing count endpoint); **Fees** → "Not connected yet" / "Not shared with you"; **Messages** → "Not available yet".
  **Academic progress** and **Attendance** have no summary source except the report-card request, so collapsed they say "Open to see…", and show the real values
  ("Exam average 77% · 2 subjects", "75% of marked classes attended") once that request has been answered. **Decision for the owner:** prefetching the report card when the browser is idle would
  show these two figures at once, at the cost of one more request on load. Not done, because the sprint's main aim is no detail fetching on first render.
- One panel open at a time; a panel's request starts on its first open and its answer is kept (2‑minute `staleTime`; the query lives above the panel, so collapse/reopen costs nothing).
  Progress and Attendance share one report-card request.
- Fees and Messages make **no request** (no data source). Without a verified child the three child panels explain why and keep the "Link a child" action; none asks for child data.
- The sections under the composition (child summary, assignments, classes, results, monthly attendance, feedback, announcements) previously loaded on first render and made up most of the requests.
  They now mount when scrolled to (the bottom fifth of the screen does not count, so a block peeking in at the foot of the first screen does not load). Their test-data banner moved with them.
- Panel state is not in the URL: after following a panel link and pressing Back, panels are minimized again (cached answers are reused when reopened).

## 5. Performance (before/after)
Conditions: production build, Edge, cold browser context, mocked parent API with a fixed 150 ms answer time, one linked child with everything shared, 3 runs each.
Raw data: `measurements/*.json`. **These measure the page's own behaviour, not the real API; real API response time was NOT TESTED.**

| Metric | Before | After |
|---|---|---|
| API requests on first load (incl. session refresh), desktop 1440×1000 | **10** | **4** |
| …excluding session refresh | 9 | 3 (`/users/me/profile`, `/parents/me/dashboard?sections=overview,upcoming`, unread-count) |
| API requests on first load, mobile 390×844 | 10 | 4 |
| Duplicate requests | 0 | 0 |
| Time to "Welcome" heading, desktop (3 runs; median) | 1727 / 1218 / 1090 ms (1218) | 1363 / 790 / 1175 ms (1175) |
| Time to "Welcome" heading, mobile | 1065 / 1151 / 1134 ms (1134) | 1215 / 1231 / 1232 ms (1231) |
| Network quiet, desktop median | 1594 ms | 1334 ms |
| JS transferred (14 → 13 files) | 234 260 B | 233 651 B |
| Console errors / failed requests | 0 / 0 | 0 / 0 |

Reading: the request count fell from 10 to 4 on both layouts. **Render time shows no reliable change** (differences are within run-to-run spread; the first render waits on the same session and dashboard calls), so no render-time improvement is claimed.
JS weight is essentially unchanged (−0.3 %). Page height at first load fell from 2953 px to 1089 px (desktop).

Requests added by opening each panel (desktop, `measurements/after-per-panel.json`):
| Opened | New panel requests | Time to content (150 ms API) |
|---|---|---|
| Academic progress | 1 (report card) | 283 ms |
| Learning information | 1 (class summary, for tutors) | 69 ms (programme/courses show at once; tutors follow) |
| Notifications | 1 (inbox) | 281 ms |
| Attendance | 0 (report card already cached) | 75 ms |
| Fees & payments / Messages | 0 / 0 | 126 / 75 ms |
| Reopen Academic progress / Notifications | 0 / 0 | 85 / 88 ms |
Opening a lower panel can scroll the detail sections into view; their 4 requests (assignments, class summary, academic record, monthly attendance) then load once and are not counted above.

## 6. Acceptance matrix (sprint §12 test list)
| # | Test | Result |
|---|---|---|
| 1 | All six collapsed on first load (aria-expanded false, no detail requests) | PASS |
| 2–3 | Expand / collapse Academic progress | PASS |
| 4 | Expand Learning information | PASS |
| 5 | Notifications (real unread count, inbox on open, View all → `/parent/notifications`) | PASS |
| 6 | Attendance (real totals, no invented days) | PASS |
| 7 | Fees & payments (with and without `VIEW_FEES`; no request) | PASS |
| 8 | Messages (unavailable; no request) | PASS |
| 9 | Switch directly between cards (only one open) | PASS |
| 10 | Reopen a loaded card (0 new requests) | PASS |
| 11 | Retry a failed detail request | PASS |
| 12 | No linked children (all six usable; Link a child works; no child request) | PASS |
| 13 | One linked child | PASS |
| 14 | Several children (only the chosen child asked; switching minimizes panels) | PASS |
| 15 | Unauthorized guardian (API refuses → error, no panels, no `/children/` request) | PASS (mocked refusal) |
| 16 | Missing/restricted providers (no request, honest text) | PASS |
| 17 | Keyboard (Enter, Space, Tab reaches all six, focus stays, ring visible, reduced motion) | PASS |
| 18 | Mobile touch (tap opens/switches, no overflow) | PASS (emulated touch; no physical device) |
| 19 | Browser back/forward | PASS (see §4: state is not in the URL) |
| 20 | No duplicate requests; no polling for 4 s after load | PASS |
Also: desktop with each panel open → no card overlaps another, family and connectors stay, no sideways scroll (PASS); tablet 820, mobile 390 and 360 (PASS).

## 7. Security and resource safety
- **Client side — PASS (tested):** no child-specific request without an ACTIVE verified child and the matching permission (`VIEW_PROGRESS` for the report card, etc.); the browser never sends a second child's id unprompted; Fees/Messages request nothing; only published figures the existing endpoints return are shown.
- **Server side — superseded by §11 (tested against a throwaway database).** Originally NOT TESTED: guardian–child authorization, cross-child IDOR, per-permission enforcement, published-results-only and tenant isolation belong to the unchanged parent/analytics endpoints. They were not re-audited or run against a live API/database. Frontend hiding is not relied on, but this sprint does not prove the backend.
- Resources: the only new browser resource is an `IntersectionObserver`, disconnected on unmount and after it fires; no timers, no polling (checked: no requests for 4 s after load), no new listeners. TanStack Query aborts in-flight requests when their last observer leaves. Heap/long-session profiling was done afterwards: see §11.
- No sensitive data is logged by the new code.

## 8. Commands run (this sprint)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run build` | PASS |
| `npx vitest run` | PASS, 600 passed, 2 skipped (63 files; +6 new) |
| `npx playwright test e2e/parent-dashboard-panels.spec.ts e2e/parent-dashboard.spec.ts e2e/parent-dashboard-perf.spec.ts` | 64 passed, 1 skipped (the evidence-only "before" screenshot test) |
| `npx playwright test e2e/dashboard.spec.ts` (student dashboard; shares `DashCard`) | 24 passed |
| `npx playwright test e2e/mocked.spec.ts -g parent` | 14 passed, **1 failed (pre-existing)**: "every parent sidebar entry opens" looks for "Parent navigation" but the sidebar is labelled "Parent Main" (portal-shell.tsx:134, committed earlier; not touched here) |
| Lint | **BLOCKED**: the web app has no ESLint config (`eslint` exits "couldn't find an eslint.config.*") and no lint script. `tsc --noUnusedLocals` was used to clear unused imports in the touched files. |

## 9. Existing tests changed (not weakened)
- `parent-dashboard.spec.ts`: the mock moved to `support/parent-mock.ts`; PAR‑002/004 tests now open the panel (or scroll the detail sections in) before asserting the same content. The old assertion "Fees card absent without VIEW_FEES" became "Fees panel says it is not shared", because the sixth panel is now always Fees & payments (Upcoming activities moved into the lower sections).
- The EDU‑PAR‑003‑FIX‑01 blocks (click anywhere on a card opens a page; Fees/Messages open a drawer) were **removed and replaced** by `parent-dashboard-panels.spec.ts`: this sprint changes a click to expand the panel, with links inside. The drawer component is still used by the student dashboard's `DashCard`.

## 10. Remaining blockers / open items
- Server-side authorization: tested in §11. Real API *timings*: still not measured.
- Lint: no ESLint configuration in the web app.
- Academic progress / Attendance collapsed summaries show real values only after first open (decision in §4).
- Deployed version comparison not done; nothing deployed.

## 11. Final verification (2026-12-21)
No source in the panels, lazy-load or cache code was changed. One of my own new tests was corrected (§11.7). Nothing committed, pushed or deployed. **All real-API work ran against a throwaway local PostgreSQL 17 (migrations 0001+ from `infra/database/migrations`) and the built API on `localhost:3002`; no live Supabase/production account, row or credential was touched.** Scripts and raw results: `final-verification/` (hard-coded to my scratch paths; the harness stands up the DB + API, `seed*.js` create users and data, `checks.js`/`ui.js`/`iso.js`/`mem.js` are the checks).

### 11.1 Real API and guardian–child authorization (PASS, with limits)
Fixture: parents A, B, C (C has no child); students kidA (A, ACTIVE, all 7 permissions), kidB (A, ACTIVE, `VIEW_PROGRESS`/`VIEW_PROFILE`/`VIEW_ENROLMENT`/`RECEIVE_NOTIFICATIONS` only), kidC (A, link SUSPENDED), kidD (B, ACTIVE), plus an unlinked student. Course/progress/attendance/notification rows carry distinguishable markers per child.

| Check (HTTP, existing endpoints) | Result |
|---|---|
| No token / garbage token on dashboard and report card | 401 |
| Parent A: dashboard, report card for kidA and kidB (own data, marker values 70 % / 40 %) | 200, correct child's figures only |
| Parent A asking for kidD (other family), kidC (suspended), an unlinked student, a random UUID: dashboard `studentId=` and report card | 403 (malformed id 400) |
| Parent B → kidA report card; unlinked parent C → kidA report card | 403, no kidA data in body |
| Parent B → kidD | 200, only kidD data |
| Attendance (monthly): kidA (granted) 200; kidB (no `VIEW_ATTENDANCE`) 403; kidD by A 403; kidD by B without the permission 403 | PASS |
| Academic record: kidA unrestricted; kidB 200 but `results`/`feedback` null with restriction text naming the missing permission (by design, the API reports the restriction in the body); kidD by A 403 | PASS |
| Report card for kidB: `attendance` is null (permission-trimmed in the service) | PASS |
| A student calling the parent dashboard: 200 with no children (empty guardian view of themself); student calling report card / attendance of a child: 403 | PASS |
| Notifications: each user sees only their own inbox (parent inbox is the parent's own, not a child's) | PASS |

37 scripted checks: 33 matched first time. The other 4 were wrong expectations in my script, not API faults: the report card lists no subject names because my first seed had no subject (percentages were correct), and the academic-record restriction is a 200 with a restriction body. Re-run with corrected expectations: all PASS.

Observation (existing behaviour, not changed): the dashboard list also returns the suspended link, with the student's name masked as "Pending Verification" and empty permissions; the web app filters it out of the child picker. ParentsController has no role guard (a student gets an empty guardian view, as noted above).
Limits: one database, synthetic data, a handful of children; not a penetration test; the unchanged API code paths were not read line by line.

### 11.2 Cross-child isolation and section permissions in the real UI (PASS)
Real browser (Edge) against the real API, 1440×1000. Logged in as A, B and C in turn:
- First load: exactly 3 requests (`users/me/profile`, `notifications/unread-count`, `parents/me/dashboard?sections=overview,upcoming`), all 200; six panels collapsed; no report-card, attendance, inbox, class-summary or assignment request.
- Open Progress (kidA): exactly one request, report card for the selected child's id, 200.
- Switching to kidB: only kidB's id is requested; no request ever carried kidC, kidD or the unlinked student's id; no response body ever contained family-D or suspended-child data; no leak in the page text for A, B or C.
- kidB Attendance panel: "Attendance is not shared with you" and **no attendance request was made**; kidA Attendance shows the real 100 % of 1 class.
- Parent B sees only kidD and B's own notice; parent C (no child) gets the no-child state with just 4 requests and no child-specific call.
- The only console error was `GET /favicon.ico` 404 (the site has no favicon file; not part of this change).
Note: after browser Back the child picker returns to the first child (existing `useState('')`), which my test first misread as a permission fault.

### 11.3 Memory and resource cleanup (PASS, single-run measurements)
Edge via CDP, forced GC before each reading, real API, one session:

| Step | JS heap | DOM nodes | JS listeners | live IntersectionObservers |
|---|---|---|---|---|
| Baseline, collapsed | 6.23 MB | 541 | 375 | 2 |
| After 30 toggles (warm-up) | 7.22 MB | 996 | 386 | 1 |
| +180 / +360 / +540 more toggles | 7.76 / 7.88 / 8.14 MB | 996 / 996 / 996 | 386 / 386 / 386 | 1 |
| 20 child switches with Progress open | 7.98 MB | 570 | 377 | 2 |
| 25 route round trips dashboard↔children | 8.43 MB | 547 | 378 | 2 |
| 10 scrolls in/out of the lazy section | 8.52 MB | 789 | 387 | 1 |
| After 125 s idle | 8.52 MB | 789 | 387 | 1 |

Reading: DOM nodes and listeners are exactly flat across 540 toggles; heap rose about 0.9 MB over those toggles with the growth slowing (+0.54, +0.12, +0.26 MB), which is consistent with caches/JIT rather than a leak, but a single run cannot prove "no leak" and I make no stronger claim. 540 toggles caused 0 requests (cache); 125 s idle caused 0 requests (no polling, no timers: 0 live `setInterval`). 48 observers were created across the session; each one the app creates disconnects once it fires or unmounts; the 1–2 that stay live are Next.js link-prefetch observers (they unobserve rather than disconnect, so my disconnect counter shows them). Not done: a heap snapshot diff, other browsers, mobile devices, sessions longer than a few minutes.

### 11.4 Sidebar-label mismatch (root cause found; documented, not changed)
The real sidebar is `<nav aria-label="Parent Main">` (confirmed in the running app; "Parent navigation" matches nothing). Cause: commit `91605b6` (EDU-WEB-041, i18n) changed `portal-shell.tsx` from `` `${PORTAL_LABEL[portal]} navigation` `` to `` `${portalName} ${t('nav.main')}` `` and the specs were never updated. So the failures in `mocked.spec.ts` ("every {student,tutor,parent,admin} sidebar entry opens", "session expires… returns to login") are stale test locators, not a product defect and not caused by EDU-PAR-005. 12 locations in 10 spec files use the old names (`mocked.spec.ts` 124/216/969/1890, `real-api`, `*-seeded`, `tutor-evaluation`, `certificates-seeded`, …). I did not edit them: they belong to other sprints and some are in already-dirty files. Suggested fix: one shared `sidebar(page, portal)` helper using `name: /Main$/`, or add an explicit `data-testid`.

### 11.5 Detail-navigation links after accordion expansion (PASS)
Real app and API; each link was opened from its expanded panel, checked for the right URL, a non-error page and no 4xx/5xx, then Back: Progress → Details `/parent/progress`; Progress → Report card `/parent/reports`; Learning → Child profile and enrolment `/parent/children`; Notifications → View all `/parent/notifications`; Attendance → Report card `/parent/reports`; Messages → Open notifications `/parent/notifications`. Not exercised against the real API: "Link a child"/"Check link status" in the no-child and pending states (covered with the mock only).

### 11.6 Lint (BLOCKED, unchanged)
`apps/web` has no ESLint configuration and no `lint` script, so no lint result exists. I added no tooling. Substitute evidence only: `tsc --noEmit` and `tsc --noUnusedLocals` on the touched files.

### 11.7 Regression runs (final)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npx vitest run` | PASS: 600 passed, 2 skipped (63 files + 1 skipped file) |
| `npm run build` (default API_URL) | PASS |
| `parent-dashboard-panels` + `parent-dashboard` + student `dashboard.spec.ts` | 85 passed, 1 skipped (the evidence-only screenshot test) |
| `mocked.spec.ts -g parent` | 14 passed, 1 failed (stale sidebar label, §11.4) |
| `parent-dashboard-perf.spec.ts` | not re-run (it rewrites the §5 measurement files; unchanged code) |

Test corrected: "Fees & payments and Messages: … no request is made for them" asserted that the *total* request count stayed constant. Expanding two panels can move the page far enough for the lazy detail section to cross the scroll threshold and load its six requests (class summary, monthly attendance, inbox, report card, assignments, academic record), so the test failed intermittently, then consistently once the machine was busier. That is the intended scroll rule, not a Fees/Messages request. It now asserts that no fee/payment/invoice/message/inbox/conversation request occurs; the six requests are shown to be exactly the lazy-detail set. Passes 3/3 repeated runs.

### 11.8 Git review
EDU-PAR-005 change set (only): `apps/web/src/app/parent/dashboard/page.tsx`, `components/parent/{dashboard,academic-record,panel-card,panels}.tsx`, `family-dashboard.module.css`, `components/lazy.tsx`, `lib/parentDashboard.ts`, tests `tests/parentPanels.test.ts`, `e2e/{parent-dashboard,parent-dashboard-panels,parent-dashboard-perf}.spec.ts`, `e2e/support/parent-mock.ts`, and `docs/evidence/EDU-PAR-005/`. No parent file imports student or admin code. Separate, still-uncommitted work present in the same tree and NOT part of this change: the student dashboard redesign (`app/student/dashboard/page.tsx`, `components/student/dashboard/`, `lib/studentDashboard.ts`, their tests, `e2e/dashboard.spec.ts`, the student edits in `e2e/mocked.spec.ts`, `docs/evidence/EDU-STUDENT-DASHBOARD-UI-001/`), which depends on the unchanged `DashCard`/`DASHBOARD_THEME` exports kept in `parent/dashboard.tsx`; and all admin, tutor, API, account-admin, evidence-PNG and report files listed by `git status` (none edited this sprint).

### 11.9 Final status list
- **PASS:** real-API guardian–child authorization (§11.1); cross-child isolation and section permissions in API and UI (§11.2); on-demand requests, no idle prefetch, two-minute cache, no polling (real browser); six panels collapsed by default, one open at a time; detail links (§11.5); honest Fees/Messages states; memory/cleanup measurements (§11.3, single run); tsc, vitest, build; 85 browser tests; layout unchanged.
- **FAIL (pre-existing, not from this change):** `mocked.spec.ts` "every parent sidebar entry opens" and the same stale label in tutor/student/admin variants and the session-expiry test, from the sidebar rename in `91605b6` (§11.4).
- **BLOCKED:** lint (no ESLint configuration).
- **NOT TESTED:** real API timings/latency and any deployed or production environment; heap-snapshot diff, long sessions, other browsers/devices; "Link a child"/"Check link status" links against the real API; the other tutor/admin responsive failures seen earlier (not investigated); a penetration-style review of the unchanged API code; `parent-dashboard-perf.spec.ts` re-run.