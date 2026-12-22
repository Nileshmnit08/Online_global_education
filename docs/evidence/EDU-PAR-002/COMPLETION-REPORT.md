# EDU-PAR-002 — Parent Dashboard visual redesign: completion report

**Status: PARTIALLY COMPLETE.** The redesign is built, tested and uncommitted. Some sections of the reference have no data source on the platform, so they show an honest "not connected" or "not shared" state instead of figures (see §9).

Status words: **PASS** = ran and passed · **FAIL** = ran and failed · **BLOCKED** = cannot run without something outside this sprint · **NOT TESTED** = not run.

Nothing was committed, pushed or deployed. There was no migration and no database change.

## 1. Engineering standards (waiver)

- `EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` do not exist. The sprint was first reported **BLOCKED**.
- The owner approved a waiver **for EDU-PAR-002 only** (2026-12-21). Substitutes used:
  - `docs/architecture/technical-standards.md`
  - `docs/adr/0002-api-communication-standards.md` (status: Proposed)
- The two missing documents remain documentation debt.

## 2. Existing implementation audited

| Area | Found |
|---|---|
| Git | `main` at `b117ecb` (local, not pushed). About 111 uncommitted entries from other sprints were left untouched. |
| Route | `app/parent/dashboard/page.tsx` (4 stat cards, assignments, classes, two "not connected" panels); `app/parent/[section]/page.tsx`; the shell `PortalGuard`. |
| Reports read | `docs/sprints/EDU-020-parent-child-linking-report.md` (verification states; `VIEW_FEES` never inferred) and `EDU-021-parent-monitoring-dashboard-report.md` (providers return `NOT_INTEGRATED` instead of invented data). |
| `GET /parents/me/dashboard` | Checked in code (`ParentMonitoringService.getParentDashboardHome`). Returns `parentProfile`, `children` (with `grantedPermissions`) and `selectedChildId`. Each `summary` section is gated by its own guardian permission and answers `RESTRICTED` when not granted. Rejects a `studentId` that is not an ACTIVE child (403). |
| Providers wired (`parents.module.ts`) | Assignments → `ParentAssignmentsService` (real). Class schedule → `ParentClassesService` (real). Calendar → published platform events (real). **Attendance, results and learning progress → `NOT_INTEGRATED`.** |
| `/me/children/:id/{overview,attendance,results,progress,calendar,notifications}` | Present and permission-gated. Attendance, results, progress and notifications return `NOT_INTEGRATED`, so the dashboard does not call them. |
| Fees | `VIEW_FEES` exists. The only fee data is `financialInfo: { status: 'NOT_INTEGRATED', invoices: [] }`. **There is no fees module.** |
| Notifications | `/students/me/notifications` is scoped to the caller's own user id and has no role restriction, so a parent's own inbox works. The shell bell already uses its unread count. **`/parent/notifications` returned 404** (no route). |
| Messages | `/communications/conversations` holds student–tutor enquiries only. The parent portal has no messages page. |
| Real per-child data that already exists | The parent report card `/analytics/parents/me/children/:id/report-card` (E2E-003/004): subject completion, released marks and attendance from the class registers. The API requires an ACTIVE link with `VIEW_PROGRESS`; attendance needs `VIEW_ATTENDANCE`; marks need `VIEW_RESULTS` and `VIEW_ASSIGNMENTS`. |
| Reusable UI | `Card`, `Progress`, `EmptyState`, `Unavailable`, `ErrorState`, `LoadingState`, `Avatar` (initials only: "the platform cannot return a stored photo yet"), `AssignmentOverview`, `ClassOverview`, `NotificationCenter`. |

## 3. What was built

| File | Change |
|---|---|
| `apps/web/src/app/parent/dashboard/page.tsx` | Rewritten layout: header, child summary, card grid, assignments and classes. Same data flow as before (one dashboard call; `?studentId=` on switch). |
| `apps/web/src/components/parent/dashboard.tsx` (new) | `ParentHeader` (welcome, "Parent of …", child picker, quick links Overview / Child profile / Notifications with unread badge / Settings), `ChildSummary`, `AcademicProgressCard`, `AttendanceCard`, `LearningInfoCard`, `UpcomingCard`, `NotificationsCard`, `FeesCard`, `MessagesCard`, `DashCard`. |
| `apps/web/src/lib/parentDashboard.ts` (new) | Pure rules: link state, permissions, greeting, "Parent of" line, percentages, attendance bar, tutors per child. |
| `apps/web/src/app/parent/[section]/page.tsx` | Added the `notifications` section (reuses `NotificationCenter`, no onward links). **Fixes the pre-existing 404 behind the parent bell.** |
| `apps/web/tests/parent-dashboard.test.ts` (new) | 13 unit tests |
| `apps/web/e2e/parent-dashboard.spec.ts` (new) | 16 browser tests, plus an evidence-only "before" capture |

No API endpoint, model, permission, provider or migration was added or changed.

### Mapping to the brief

| Brief section | Implemented as | Data source |
|---|---|---|
| A. Header | Welcome with the parent's name from `parentProfile`, never the email; initials avatar; unread badge; child picker when more than one child is ACTIVE | Dashboard, unread count |
| B. Overview | Child card (name, programme) plus 4 figures: course completion, attendance rate, pending assignments, active courses | Report card, assignments, dashboard overview |
| C. Academic progress | Per-subject completion bars; marks only when shared; published examination average | Report card |
| D. Learning information | Programme, active courses, groups, tutors (from class records). Named "Learning information", not "School". | Dashboard overview, class summary |
| E. Attendance | Rate, a present/late/excused/absent bar and counts. **No day-by-day calendar** (no per-day source for parents). | Report card (attendance registers) |
| F. Announcements | The parent's own notifications, read/unread, link to `/parent/notifications` | Notifications |
| G. Fees | Shown **only** with `VIEW_FEES`, and says fee records are not connected. **No amounts.** | Permission only (no fee data exists) |
| H. Messages | States that parent messaging is not available | None exists |
| I. Quick navigation | Overview, Child profile (`/parent/children`), Notifications, Settings (`/parent/settings`) | Existing routes |

### Design decisions

- **Brand:** the platform's own ("Global Online Education", from the shell). The sample brand was not used.
- **Colour:** the parent portal's token is green (each portal has its own accent). The light-blue/white theme and blue actions are scoped to the dashboard by overriding `--accent` on its wrapper, so other parent pages are unchanged. **Owner decision:** whether the whole parent portal should become blue (it would then match the student portal).
- **Not reproduced from the reference:** the illustration, and any figure the platform does not hold (fees, attendance calendar days, messages).

## 4. Tests and results

| Check | Command | Result |
|---|---|---|
| Web type check | `npx tsc --noEmit -p .` | **PASS** (0 errors; re-run after the last change) |
| Unit tests (new) | `npx vitest run tests/parent-dashboard.test.ts` | **PASS** 13/13 (re-run after the last change) |
| Unit tests (all web) | `npx vitest run` | **PASS** 575 passed, 2 skipped (was 562; +13 new) |
| Production build | `npm run build` | **PASS** |
| Lint | — | **NOT TESTED**: `apps/web` has no lint script and no ESLint config |
| Browser, new spec | `npx playwright test e2e/parent-dashboard.spec.ts` | **PASS** 16/16 (first run: 2 locator mistakes in my test, fixed with an exact `combobox` role) |
| Browser regression (parent-related specs: `mocked`, `i18n`, `admin-accounts`, `register`, `tutor-evaluation`, plus the new spec) | `npx playwright test …` | 343 passed, **17 failed**, 5 skipped. **All 17 are existing baseline failures**: each is on the EDU-TUTOR-E2E-004 baseline list (sidebar label drift, lesson player and others). **0 new failures.** |
| Real-API parent specs (`parent-*-seeded`, `real-api`) | — | **NOT TESTED** (need a seeded throwaway API; gated by environment variables) |

The `linkState` change for `INVITED` links was made after the browser run. It is covered by the unit test; the browser pending test uses `PENDING_VERIFICATION`, which is unaffected.

### Scenarios (brief §8)

| # | Scenario | Result |
|---|---|---|
| 1 | One linked child | **PASS** |
| 2 | Several children (switch requests that child; cards follow) | **PASS** |
| 3 | No linked child | **PASS** |
| 4 | Pending / unverified link (no data requested) | **PASS** (browser); `INVITED` **PASS** (unit) |
| 5 | Revoked link | **PASS** |
| 6 | No fee permission (no fees card) | **PASS** |
| 7 | Fee permission (card says not connected; no amounts) | **PASS** |
| 8 | Results not shared or unpublished (completion only, reason given) | **PASS** (UI). The published-only filter is the API's, unchanged. |
| 9 | Empty attendance and progress (dashes, never 0%) | **PASS** |
| 10 | NOT_INTEGRATED sections | **PASS** (mock answers as the providers do) |
| 11 | Failed requests (dashboard; one source) | **PASS** |
| 12 | Tablet 820, mobile 390 and 360 (no sideways scroll) | **PASS** |
| 13 | Navigation (quick links, the new notifications page; keyboard Tab reaches them) | **PASS** |

## 5. Screenshots

- **Before:** `before-desktop.png`, `before-tablet.png`, `before-mobile.png`
- **After:** `after-desktop.png`, `after-tablet.png`, `after-mobile.png`, `after-mobile-360.png`

All are from the mocked API, with fictional test names.

## 6. Security

| Check | Finding |
|---|---|
| Authentication | Unchanged (`PortalGuard`, API JWT) |
| Guardian–child authorisation / IDOR | Every per-child call goes to an endpoint that checks an ACTIVE link (dashboard: 403 for a foreign `studentId`; report card: ACTIVE plus `VIEW_PROGRESS`). The browser only sends ids the API listed for this parent. |
| Per-section permissions | The UI hides sections as a courtesy; the API still decides (RESTRICTED sections, withheld marks, attendance set to null without `VIEW_ATTENDANCE`) |
| Financial data | Fees are shown only with an explicit `VIEW_FEES`, never inferred. No fee data exists, so nothing financial is shown. |
| Published results only | Unchanged server-side filter; marks are hidden unless shared |
| Client logs | No `console` output added |
| **Finding (pre-existing, not changed)** | `DefaultAcademicCalendarProvider` and `ParentsService` child dashboard list **all published platform calendar events**, not only those of the child's institution or enrolment. The "Upcoming activities" card may therefore show other institutions' event titles. Recommend filtering by the child's institution or academic year (backend, needs approval). |
| **Finding (fixed)** | The parent bell linked to a 404 page |

## 7. Performance and memory

- **Requests on load:** dashboard 1, unread count 1 (same cache entry as the shell's bell, so no second request), notifications 1, report card at most 1 (only with `VIEW_PROGRESS`), assignments 1, class summary 1 (shared by "Learning information" and "Classes"). The browser test asserts dashboard ×1, report card ×1 and unread ×1.
- No new polling, timers, event listeners or subscriptions. React Query passes an abort signal to every request, so requests cancel on unmount.
- Switching child keeps the previous answer on screen until the new one arrives. Per-child cards remount by key, so one child's figures never show under another's name.
- Lists are capped at 4 items on the dashboard.

## 8. Not done / remaining blockers

| Item | State |
|---|---|
| Attendance calendar (day by day) | **BLOCKED**: no per-day attendance source for parents (the parent attendance provider is `NOT_INTEGRATED`) |
| Fees & payments figures | **BLOCKED**: no fees module |
| Parent messages | **BLOCKED**: no parent messaging |
| Parent profile photo | **BLOCKED**: the platform cannot serve stored photos yet (initials shown) |
| Whole-portal blue theme | Owner decision |
| Calendar events not scoped to the child's institution | Backend finding, needs approval |
| Lint | NOT TESTED (no linter configured) |
| Real-API browser run | NOT TESTED |
| Commit | Not authorised; all work is uncommitted |
