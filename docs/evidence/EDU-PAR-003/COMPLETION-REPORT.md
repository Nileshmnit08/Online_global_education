# EDU-PAR-003 — Parent dashboard: family-centred composition (completion report)

Date: 2026-12-21 · Baseline: `main` at `a33ade8` (unchanged; nothing committed, pushed or deployed).

## 0. Remediation after failed visual acceptance (deployed `d3155a8`)

### Investigation

- **Deployment.** `https://online-global-education-web.vercel.app/parent/dashboard` returns 200. Its client bundle (`/_next/static/immutable/chunks/3jheqlxl6_gmh.js`) contains the composition's `family-composition` and `family-connectors` markers, which exist only from `d3155a8`. So the live site runs the commit, and the failure is **not** a cache or deployment issue.
- **Actual cause.** In `apps/web/src/app/parent/dashboard/page.tsx` (as committed in `d3155a8`):
  - When the parent has **no ACTIVE linked child**, the page returned early with a centred `max-w-2xl` stack: the welcome card and one "My children" empty card.
  - The radial composition, illustration, platform, connectors and six panels were rendered only inside `ChildView`, i.e. only when a child was linked.
  - The account used for acceptance has no linked child, so it saw a conventional centred card layout.
- **Why the tests missed it.** Every composition test used a parent with a linked child. The no-child test asserted the *absence* of the cards.

### Changes

1. `page.tsx`:
   - The composition is now a shared `Composition` component, rendered for **every** state once the dashboard loads: no child, pending link, ended link, and one or several children.
   - `ChildView` and the new `NoChildView` both use it.
   - Only a failed or refused dashboard request (for example 403 for a guardian the API refuses) still shows just the error with a retry, because there is no trustworthy state to draw.
2. With no active child:
   - **Academic progress:** "No progress to show".
   - **Learning information:** "No enrolment to show".
   - **Attendance:** "No attendance to show". There is no calendar, so no days are drawn.
   - **Fees:** "Fee records are not connected yet".
   - **Messages:** "not available".
   - **Notifications:** the parent's own real notifications, or "No notifications yet".
   - No report card, assignments or class data is requested, and no child name, subject or figure is shown.
3. The welcome card carries the link status and **one** primary action to `/parent/children`:
   - "Link a child" when no child is linked;
   - "Check link status" when a link is pending;
   - "Review your links" when access has ended.
4. **Tablet (640–1079px):** a simplified radial arrangement.
   - Welcome card at the top.
   - Progress and information above the family.
   - The family on its own glowing platform in the middle.
   - Notifications, attendance, fees and messages below it.
   - No overlap.

   Previously, tablet was simply the picture followed by the cards.
5. `components/parent/dashboard.tsx` gains:
   - `NoChildCard`;
   - `FeesCard` wording that no longer mentions "this child" when there is none.
6. No API, provider, permission, authentication or migration change.

### Visual acceptance gate (desktop 1440px, no linked child: `after-desktop-no-child.png`, `comparison-side-by-side-no-child.png`)

| # | Requirement | Result |
|---|---|---|
| 1 | Visible central family illustration | PASS |
| 2 | Visible circular platform | PASS |
| 3 | Six surrounding panels | PASS: progress (upper left), information (upper right), notifications (left), attendance (right), fees (bottom left), messages (bottom right) |
| 4 | Visible connecting lines | PASS: 7 curves from the ring to nodes at the cards |
| 5 | Welcome card with branding and notification bell | PASS |
| 6 | Honest empty states, nothing fabricated | PASS: asserted, no child name, subject, % or ₹ on the page |

The same gate holds with one child (`after-desktop.png`, `after-desktop-fees.png`).

### Remediation test results

| Check | Result |
|---|---|
| Lint | NOT TESTED (no lint config in `apps/web`) |
| `tsc --noEmit` | PASS, 0 errors |
| `vitest run` | PASS, 577 passed, 2 skipped |
| `npm run build` | PASS |
| `e2e/parent-dashboard.spec.ts` | PASS, 24 passed, 1 skipped (evidence-only) |
| Parent-related regression specs (`mocked`, `i18n`, `admin-accounts`, `register`, `tutor-evaluation`) | First run: 326 passed, **18 failed**, 4 skipped. The 18th, which was new, was `i18n` "parent portal switches…": its catch-all mock returns notifications without a `notifications` array. The no-child page now renders the notifications card, which crashed on that shape and remounted the shell. **Fixed:** `NotificationsCard` treats a missing list as empty. After the fix, `i18n` and `parent-dashboard` pass together (49 passed, 1 skipped). The remaining 17 failures are exactly the pre-existing list recorded for EDU-PAR-002 and the first EDU-PAR-003 run (sidebar label drift, tutor/admin pages, lesson player). |

New and changed browser tests:

- No child:
  - the composition is visible, with every empty state and one Link a child action to `/parent/children`;
  - the parent's notifications are shown;
  - no child data appears and none is requested;
  - no page errors.
- Refused guardian (403): error shown, no composition.
- Desktop composition positions for both no child and a child with fees.
- 820px with and without a child: progress and information above the family, the rest below, no overlap, no sideways scroll.
- 390px with and without a child: picture first, no overlap, no sideways scroll.
- Already covered: one child, several children (switching), pending, revoked, NOT_INTEGRATED and empty sources, failed sources, notifications page, keyboard.
- Console and network: each test fails on any page error, and the spec records every API request. With no child, only the dashboard, unread count, notifications and the shell's own session and profile calls are made; the test asserts no report card or assignments request.

## 1. Waiver

The sprint-gate documents are absent from the repository. The owner approved a waiver **for EDU-PAR-003 only**, with these conditions:

- Governing documents: `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.
- Engineering safeguards still apply (see §5 and §6).
- An original SVG family illustration is acceptable.
- Fees and Messages keep an honest "Not connected" state.
- Attendance shows only the totals that actually exist, with no invented days.
- No migrations.
- No commit, push or deployment without separate approval.

The waiver expires when this sprint is complete and does not carry over to later sprints.

## 2. Documents reviewed

| Document | SHA-256 (first 16) | State |
|---|---|---|
| docs/architecture/technical-standards.md | 3FB574C0C9B29096 | unchanged since a994324 |
| docs/adr/0002-api-communication-standards.md | 9FFB72E1B823B5FF | unchanged since a994324 |

## 3. What changed (frontend only; no API, DB, auth or permission change)

| File | Change |
|---|---|
| `apps/web/src/components/parent/family-illustration.tsx` (new) | Original static SVG: a family on a sofa with a tablet, on a round platform with soft blue light. Marked `aria-hidden` because it is decorative. |
| `apps/web/src/components/parent/family-dashboard.module.css` (new) | Layout driven by container queries (see below). |
| `apps/web/src/app/parent/dashboard/page.tsx` | Radial composition: platform disc, SVG connector ring and curved lines, connector nodes, and card slots by area. The summary, assignments and classes now sit below it. |
| `apps/web/src/components/parent/dashboard.tsx` | Compact welcome card with branding, bell, greeting, child picker and quick-navigation tiles. The attendance card gains a month calendar with **no day marked**. |
| `apps/web/src/lib/parentDashboard.ts` | `monthGrid()` helper (Monday-first month grid). |
| `apps/web/tests/parent-dashboard.test.ts`, `apps/web/e2e/parent-dashboard.spec.ts` | New tests (see §4). |

Layouts:

- **Desktop (≥1080px of dashboard width):** three columns around the family picture.
  - Top centre: welcome card.
  - Upper left: academic progress. Upper right: learning information.
  - Left middle: notifications. Right middle: attendance.
  - Bottom left: fees (or upcoming activities without `VIEW_FEES`). Bottom right: messages.
  - Every card connects to the ring around the family with a curved line and node.
- **Tablet (640–1079px):** the welcome card and a large family picture span the full width, followed by a 2-column card grid. No connectors, and nothing overlaps.
- **Mobile (<640px):** one column, with the picture directly under the welcome card.

Data shown is unchanged from EDU-PAR-002 and comes only from real sources:

- Report card: subject completion, marks, and all-time attendance totals.
- Dashboard: overview and upcoming events.
- Parent notifications.

The following do not exist on the platform, so they are not shown or are shown as not connected:

- Fee amounts: shown as "Fee records are not connected yet".
- Messages: shown as "Messaging is not available for parents yet".
- Attendance by day: the calendar marks only today and says so in words.
- Profile photos.
- School buildings.

## 4. Visual comparison

- `reference.png`: the supplied reference.
- `before-desktop.png`, `before-tablet.png`, `before-mobile.png`: EDU-PAR-002, a conventional card grid.
- `after-desktop.png` (no fees permission) and `after-desktop-fees.png` (with `VIEW_FEES`): the radial composition.
- `after-tablet.png`, `after-mobile.png`, `after-mobile-360.png`.
- `comparison-side-by-side.png`: the reference beside the 1440px result.

How the result matches the reference:

- The same arrangement: header top-centre, progress upper-left, information upper-right, announcements/notifications left, attendance calendar right, fees bottom-left, messages bottom-right.
- The family on a sofa on a round platform at the centre.
- Connector lines and nodes.
- The pale blue palette and blue pill titles.

Deliberate differences:

- The art is a flat, original SVG, not a photoreal 3D render (allowed by the waiver).
- There are no decorative side vignettes (child at desk, school building, megaphone, phone).
- There are no sample fees, messages or attendance marks.
- Fees sit bottom-left instead of bottom-centre, as the brief specified.

## 5. Test results (actual)

| Check | Result |
|---|---|
| Lint | **NOT TESTED**: `apps/web` has no lint script or ESLint config. |
| Type check `npx tsc --noEmit -p .` | PASS, 0 errors |
| Unit `npx vitest run` | PASS: 577 passed, 2 skipped (61 files), including 15 in `parent-dashboard.test.ts` (2 new `monthGrid`). |
| Build `npm run build` | PASS |
| `e2e/parent-dashboard.spec.ts` | PASS: 20 passed, 1 skipped (evidence-only "before" test). |
| Parent-related regression specs (`mocked`, `i18n`, `admin-accounts`, `register`, `tutor-evaluation`) | 327 passed, **17 failed**, 4 skipped (348). **No new failures:** the same 17 failed on the EDU-PAR-002 run. The only parent one, "every parent sidebar entry opens", times out finding the shell sidebar's `Dashboard` link, which is the known label drift; the same test fails for student, tutor and admin. The other 16 are in tutor, admin and lesson-player pages this sprint did not touch. |

New browser checks (Playwright, mocked API answering as the real one does):

- **Desktop 1440:**
  - Illustration visible.
  - Welcome card centred above the family.
  - Progress, notifications and fees more than 200px left of the family centre; information, attendance and messages more than 200px right.
  - Top-to-bottom order on both sides.
  - 7 connector paths.
- **820 and 390:** the illustration is wide and comes before every card, and no two cards overlap.
- **820, 390 and 360:** no horizontal scroll (existing tests).
- **Calendar:** `aria-label` "… calendar, no days marked", exactly one `aria-current="date"`, and the explanatory note is present.
- All EDU-PAR-002 behaviour tests still pass:
  - permissions: fees, marks, progress;
  - pending, revoked and no-child states;
  - empty and failed sources;
  - notifications page;
  - keyboard.

Tracked screenshots under `docs/evidence/**` and `docs/frontend/screenshots/**` were backed up before the Playwright runs and restored afterwards, verified by hash. Only `docs/evidence/EDU-PAR-003/` is new.

## 6. Security audit

| Safeguard | Finding |
|---|---|
| Authentication | Unchanged. The page sits in the parent shell; no route or guard was changed. |
| RBAC/ABAC, guardian–child isolation | Unchanged API calls. The child id comes only from the server's `children` list. The picker offers only ACTIVE links. A non-ACTIVE or foreign id gets 403 from the API (tested with the mock behaving like the API). The report card is requested only with `VIEW_PROGRESS`. |
| Financial data | The fees card renders only with `VIEW_FEES` and shows no amounts. No fee data exists on the platform. |
| Input validation, data exposure | No new inputs. The illustration is static and has no user data. No new fields are requested or rendered. |
| API reliability, error handling | Each card keeps its own loading, error and retry states. A dashboard failure shows an alert with a retry and no empty cards (tested). |
| Pre-existing finding (not changed) | The calendar provider lists all published platform events, not scoped to an institution. Recorded in EDU-PAR-002 and still open. |

## 7. Performance and memory audit

- Requests per load are unchanged from EDU-PAR-002:
  - dashboard ×1;
  - unread count ×1, sharing the shell bell's cache key;
  - notifications ×1;
  - report card ≤1;
  - assignments ×1;
  - class summary ×1.
- The spec asserts single calls for the dashboard, report card and unread count.
- Requests use React Query with an AbortSignal, so they cancel on unmount or child switch.
- No timers, intervals, global listeners, observers or subscriptions were added.
- The illustration and connectors are static inline SVG: no animation, no images to download, no JS layout measuring. Positioning is pure CSS, using container queries and percentage nodes.
- `MonthCalendar` computes about 42 cells per render. That is negligible, and it is not re-rendered by timers.
- The illustration's gradient ids are fixed. It must render only once per page, which is true today.

## 8. Accessibility and responsiveness

- The decorative SVGs (illustration, connectors, nodes, disc) are `aria-hidden`.
- Cards keep their h2 headings.
- The calendar is a labelled table with `aria-current="date"`.
- Keyboard order follows the DOM: welcome card, then cards in reading order (tested).
- Layout is set by the dashboard's own width, so it holds with the sidebar open or closed.

## 9. Remaining limitations

1. The illustration is a stylised flat SVG, not the photoreal 3D look of the reference.
2. Attendance totals are all-time, not monthly. The calendar marks no days because day-level attendance is not available to parents.
3. Fees and parent messaging have no data source; both show "not connected".
4. No profile photo is shown; the avatar uses initials.
5. Calendar events are not scoped to an institution (pre-existing security finding).
6. The parent portal accent outside the dashboard stays green, from the shell tokens.
7. Lint is not configured for `apps/web`.
8. No migration, commit, push or deployment was made. All of these need separate approval.
