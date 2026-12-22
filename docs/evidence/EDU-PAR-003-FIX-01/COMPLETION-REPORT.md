# EDU-PAR-003-FIX-01 — Parent dashboard: functional interactivity and navigation repair

Date: 2026-12-21 · Baseline: `main` at `ff46375` (as approved) · Nothing committed, pushed or deployed. No migration.

## 1. Waiver and documents

`docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` do not exist. Work stopped until the owner approved a waiver **for this sprint only**. The waiver named these two documents in their place, and both were read in full:

| Document | Relevant rules applied |
|---|---|
| `docs/architecture/technical-standards.md` | §4 and §6: WCAG 2.2 AA (keyboard navigation, screen-reader semantics), role-aware routing, standard error and loading states. §2: TypeScript strict. |
| `docs/adr/0002-api-communication-standards.md` | `/api/v1` REST envelope. No API was added or changed. |

Excluded, as approved:
- the admin-users changes in `accounts.tsx`;
- the deleted `apps/admin-web/.../tutors` files;
- the modified evidence screenshots;
- the untracked `admin-queues.spec.ts`.

None of them was touched.

## 2. Root cause (reproduced before any change)

A temporary diagnostic browser test (deleted afterwards) ran against the `ff46375` build at 1440px. For every dashboard card it listed:
- the card's links and buttons;
- whether the card itself was clickable;
- what `document.elementFromPoint` hit at the card's centre and at each control's centre.

Output, no child linked:

```
Welcome, Meera | card is clickable: no | controls: Brand, bell, Link a child, Overview, Child profile, Notifications, Settings
Academic progress    | centre hit: card | card is clickable: no | controls: NONE
Learning information | centre hit: card | card is clickable: no | controls: NONE
Notifications        | centre hit: card | card is clickable: no | controls: View all →
Attendance           | centre hit: card | card is clickable: no | controls: NONE
Fees & payments      | centre hit: card | card is clickable: no | controls: NONE
Messages             | centre hit: card | card is clickable: no | controls: NONE
```

Output, one child linked:

```
Academic progress    | card is clickable: no | controls: Details →
Learning information | card is clickable: no | controls: Profile →
Notifications        | card is clickable: no | controls: View all →
Attendance           | card is clickable: no | controls: Details →
Fees & payments      | card is clickable: no | controls: NONE
Messages             | card is clickable: no | controls: NONE
```

**Cause: the cards had no interaction.**
- No card was clickable as a whole.
- Fees and Messages never had a control.
- With no child, four of the six cards had none.
- With a child, the only targets were small "Details", "Profile" and "View all" text links in the card corner.

**Ruled out:**
- *Overlay interception.* Every control and card centre within the viewport hit the card itself, not the connector SVG, the platform disc or the illustration. The connector SVG and nodes already had `pointer-events: none`, and the cards sit above them at `z-index: 2`.
- *Disabled conditions.* There were none.
- *Event propagation.* There were no handlers to interfere.
- *Missing routes.* Every existing link already pointed at a route the parent router serves.
- *Console errors.* The diagnostic recorded no page errors.

## 3. Routes inspected and reused

The parent router is `app/parent/[section]/page.tsx` plus `app/parent/dashboard/page.tsx`. Unknown sections return 404 (`notFound()`). The sidebar config is `lib/nav.ts`.

| Route | Exists | Used for |
|---|---|---|
| `/parent/dashboard` | yes | Overview quick link |
| `/parent/children` | yes (`ParentFamilyDashboard`: link a child, profiles) | Learning information card, Child profile, Link a child |
| `/parent/progress` | yes (`ParentMonitoringDashboard`) | Academic progress card |
| `/parent/reports` | yes (report cards, including attendance totals) | Attendance card (no separate parent attendance page exists) |
| `/parent/live-classes` | yes | Upcoming activities card |
| `/parent/notifications` | yes | Notifications card, View all, Messages drawer onward link |
| `/parent/settings` | yes | Settings quick link |
| fees, messages, attendance | **no** | Not invented. Fees and messages open an explanation drawer; attendance uses the report card. |

## 4. Changes

| File | Change |
|---|---|
| `apps/web/src/components/parent/dashboard.tsx` | `DashCard` gains `open`, which makes the **whole card** clickable using the stretched-control pattern (details below). New `ExplainDrawer`, built on the native modal `<dialog>`. New `OPEN` route/explanation table and `noChildOpen()`. Every card is wired to it. |
| `apps/web/src/app/parent/dashboard/page.tsx` | The no-child cards get `noChildOpen(...)` explanations, using the same link-state wording as the welcome card. |
| `apps/web/e2e/parent-dashboard.spec.ts` | 13 new interaction tests (§6) |

How the whole-card click works:
- The card title is the single link (navigation) or button (explanation).
- An `::after` overlay on that link or button covers the card, so there are no nested clickable elements.
- The card's own links and buttons (Report card, View all, Try again, the child picker) are lifted above the overlay and keep their own destinations.
- Clickable cards get a pointer cursor and a subtle hover lift with a stronger border and shadow; the lift is removed under `prefers-reduced-motion`.
- Focus shows a visible ring around the whole card.
- Each control has an `aria-describedby` hint that says what it does, for example "Opens academic progress.".

The explanation drawers use the native modal `<dialog>`:
- focus moves into the drawer and is trapped there;
- Escape and Close dismiss it (both tested); clicking the backdrop also dismisses it (implemented, not separately tested);
- focus returns to the card;
- it is mounted only while open.

The radial layout, illustration, connectors and card positions are unchanged.

## 5. Card interaction results

| Module | With a child | No child linked |
|---|---|---|
| Academic progress | whole card → `/parent/progress` (inner "Report card" → `/parent/reports`) | drawer "Academic progress needs a linked child" → **Link a child** (`/parent/children`) |
| Learning information | whole card → `/parent/children` | drawer → **Link a child** |
| Notifications | whole card and View all → `/parent/notifications`; real unread count unchanged | same |
| Attendance | whole card → `/parent/reports` (report card with attendance totals) | drawer → **Link a child** |
| Fees & payments | drawer "Fee records are not connected yet" (no amounts, no payment page) | same |
| Messages | drawer "Messaging is not available for parents yet" → Open notifications | same |
| Upcoming activities (in the fees slot without `VIEW_FEES`) | whole card → `/parent/live-classes` | n/a |
| Child profile / Settings / Overview | `/parent/children` / `/parent/settings` / `/parent/dashboard` (`aria-current="page"`) | same |
| Link a child (welcome card) | n/a | `/parent/children`. Reads "Check link status" for a pending link and "Review your links" for an ended one. |

Empty states keep the approved wording, for example "No progress to show" and "Subject progress appears here once a linked child shares it with you.". The card stays fully clickable around them.

## 6. Tests (actual commands and results)

| Check | Command | Result |
|---|---|---|
| Lint | none | **NOT TESTED**: `apps/web` has no lint script or ESLint config |
| Type check | `npx tsc --noEmit -p .` | **PASS**, 0 errors |
| Unit | `npx vitest run` | **PASS**: 60 files passed, 1 skipped; 577 tests passed, 2 skipped |
| Build | `npm run build` | **PASS** |
| Parent dashboard browser tests | `npx playwright test e2e/parent-dashboard.spec.ts` | **PASS**: 37 passed, 1 skipped (evidence-only capture) |
| Parent-related regression | `npx playwright test e2e/parent-dashboard.spec.ts e2e/mocked.spec.ts e2e/i18n.spec.ts e2e/admin-accounts.spec.ts e2e/register.spec.ts e2e/tutor-evaluation.spec.ts` | 364 passed, **17 failed**, 5 skipped. **No new failures.** The 17 are exactly the pre-existing list recorded for EDU-PAR-002 and EDU-PAR-003: the four "every … sidebar entry opens" tests (sidebar label drift), tutor-evaluation sidebar highlight, session expiry, tutor and admin responsive fits, the lesson player (2), tutor portal (4) and tutor courses (2). None is in the parent dashboard. |

New browser tests mapped to the brief's §8:

| Brief # | Test | Result |
|---|---|---|
| 1, 2, 3, 5, 13, 14, 17 | With a child, clicking the card's empty padding opens progress, information, notifications and attendance; Back returns to the dashboard; Forward reopens the page (4 tests) | PASS |
| 4 | Inner links (Report card, View all) go to their own pages, not the card's | PASS |
| 6, 7 | Fees and Messages drawers: open, contain no amounts or names, close with Close, stay on the dashboard; Messages → Open notifications works (2 tests) | PASS |
| 8, 9, 10 | Quick navigation: Child profile, Settings, Overview (with `aria-current`) | PASS |
| 11, 12 | No child: all five non-notification cards open their drawer; Escape closes each; Attendance → Link a child → `/parent/children`; Notifications card works; welcome Link a child works; no page errors | PASS |
| 12 | Pending link: drawer says "Waiting for a link to be verified" and offers Check link status | PASS |
| 15 | Keyboard: Enter on the Fees button opens the drawer; focus is inside it; Escape closes it and focus returns to the card; Space reopens it; the Academic progress link has the description "Opens academic progress."; Enter follows it | PASS |
| 16 | Touch (`hasTouch`, `isMobile`, 390×844): tap Messages → drawer, tap Close, tap Attendance → `/parent/reports`; no sideways scroll | PASS |
| 18 | No decorative layer covers a card or control, checked by hit-testing every visible card and control in main at its centre and lower-right corner, with and without a child | PASS |
| 19 | Page errors are collected in the no-child test (none); every navigation test asserts the destination URL | PASS |

All earlier EDU-PAR-002/003 tests in the same spec still pass: one child, several children, no child, pending, revoked, fees permission, marks and progress not shared, empty and failed sources, 403 guardian, composition positions, tablet and mobile layout, keyboard.

Evidence screenshots in this folder:
- `fees-drawer-desktop.png`
- `no-child-progress-drawer.png`
- `messages-drawer-mobile.png`

Tracked screenshots under `docs/evidence/**` and `docs/frontend/screenshots/**` were backed up before the Playwright runs and restored afterwards, verified by hash.

## 7. Security

- **Authentication and roles:** unchanged. No route guard, session or role code was touched.
- **Guardian–child authorization:**
  - unchanged; no permission logic was edited;
  - cards only *link* to existing pages, and each of those pages asks the API, which enforces ACTIVE links and per-permission grants server-side;
  - the dashboard's visibility rules are presentation only, not authorization;
  - the no-child drawers send the parent to `/parent/children`, where the existing verification and consent flow applies.
- **Financial and academic data:**
  - the fees drawer shows no amounts and makes no request;
  - the messages drawer shows no conversation;
  - no child data is requested or shown when no child is linked (asserted).
- **Input and data:** no new inputs, endpoints or data fields. The drawer content is static text.
- **Pre-existing finding (unchanged):** platform calendar events on "Upcoming activities" are not scoped to the child's institution, as recorded in EDU-PAR-002.

## 8. Performance and memory

- **No new requests.** The drawers make none, and the card links prefetch nothing beyond Next.js's default link behaviour.
- **Request counts:** the existing single-request assertions (dashboard ×1, report card ×1, unread ×1) still pass.
- **Listeners:** the drawer is mounted only while open, and its effect closes the dialog on unmount. No global listeners, timers or subscriptions were added. The native dialog handles Escape and focus.
- **Rendering:** the cards' hover lift uses `transform`, with no layout thrash, and is disabled for reduced motion. The overlay is a CSS pseudo-element, so no extra DOM nodes are added.
- **Cancellation:** in-flight queries still use React Query abort signals and cancel on navigation.

## 9. Limitations and blockers

1. Fees and parent messaging have no backend. Their cards explain this and lead nowhere invented. Building them is out of scope.
2. There is no dedicated parent attendance page. Attendance totals are on the report card (`/parent/reports`), and day-level attendance is not available to parents.
3. Lint is not configured for `apps/web`.
4. Tests run against a mocked API that mirrors the real one. Real-API parent specs need a seeded throwaway API and were **NOT TESTED**.
5. No commit, push or deployment was made. Each needs separate approval.
