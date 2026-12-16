# EDU-PERF-004 — Tutor Navigation Audit (Phase 1, baseline)

Method: Playwright (Edge) against a production build; tutor logged in with a seeded throwaway account; each sidebar item clicked from the dashboard, then each route hard-loaded. Evidence: `docs/evidence/EDU-PERF-004/navigation-baseline.json`, `routes-baseline-local.json` (`sidebar`, `links`).

## 1. Sidebar inventory

Source of truth: `apps/web/src/lib/nav.ts` (`NAV.tutor`); rendered by `PortalShell` in `apps/web/src/components/portal-shell.tsx`, mounted once by `app/tutor/layout.tsx` (`<PortalGuard portal="tutor">`), so the shell is persistent between pages.

| Label | Expected | Actual href | Route file | Component | Permissions | API deps (first paint) | Loading state | Error boundary | Client-nav URL change / usable (local) | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard | /tutor/dashboard | /tutor/dashboard | `app/tutor/dashboard/page.tsx` | tutor dashboard | tutor portal | 41 calls (submissions fan-out) | in-component skeleton | none | 26 ms / n/a (first page) | **PASS** route, **FAIL** perf |
| My Courses | /tutor/courses | /tutor/courses | `app/tutor/courses/page.tsx` | course list | tutor | 15 calls | skeleton | none | 60 / 146 ms | PASS, slow in prod model |
| My Students | /tutor/students | /tutor/students | `app/tutor/students/page.tsx` | students | tutor | 38 calls | skeleton | none | 106 / 195 ms | PASS, **FAIL** perf |
| Class Schedule | /tutor/classes | /tutor/classes | `app/tutor/classes/page.tsx` | classes list | tutor | 6 calls, 60 s poll | skeleton | none | 44 / 455 ms | PASS |
| Live Classes | /tutor/live-classes | /tutor/live-classes | `app/tutor/live-classes/page.tsx` | live-classes | tutor | 5 calls, 30 s/60 s poll | skeleton | none | 53 / 119 ms | PASS |
| Assignments | /tutor/assignments | /tutor/assignments | `app/tutor/assignments/page.tsx` | assignments dashboard | tutor | 45 calls | skeleton | none | 55 / 218 ms | PASS, **FAIL** perf |
| Student Performance | /tutor/progress | /tutor/progress | `app/tutor/[section]/page.tsx` (`progress`) | StudentProgress | tutor | 4 calls | skeleton | none | 49 / 81 ms | PASS route; **defect**: shows `studentId.slice(0,8)` instead of student names |
| Reviews & Ratings | /tutor/reviews | /tutor/reviews | `app/tutor/reviews/page.tsx` | reviews | tutor | 5 calls | skeleton | none | 57 / 128 ms | PASS |
| Earnings | discover | **no href** (disabled `<span aria-disabled>` with "Soon" badge) | `app/tutor/[section]/page.tsx` (`earnings`) → `ComingSoon` | ComingSoon | tutor | 3 calls (shell only) | n/a | none | n/a | **Honest placeholder.** `/tutor/earnings` exists and says payments are not built; it is not linked. No payment backend exists, so nothing real can be implemented. |
| Messages | /tutor/messages | /tutor/messages | `app/tutor/messages/page.tsx` | inbox | tutor | 5 calls, 20 s poll | skeleton | none | 63 / 420 ms | PASS |
| Notifications | /tutor/notifications | /tutor/notifications | `app/tutor/notifications/page.tsx` | notifications | tutor | 4 calls | skeleton | none | 48 / 115 ms | PASS |
| Profile & Settings | /tutor/profile | /tutor/profile | `app/tutor/profile/page.tsx` | profile | tutor | 5 calls | skeleton | none | 67 / 122 ms | PASS |

"Usable" for Dashboard is not valid in the baseline file (negative value, harness ordering when the first page is the starting page). The hard-load figure for the dashboard is 419 ms.

Local timings exclude the production network and DB latency; see ROUTE-AUDIT for modeled production numbers.

## 2. Shell controls

| Control | Result |
|---|---|
| Sidebar links | All use Next `Link`; **PASS** SPA navigation, no document reload |
| Back / Forward | **PASS**, no reload |
| Logo (`Brand`) | Links to `/` (public home), **leaves the portal**. Works, but tutors expect the dashboard. Recommended fix: link to `/tutor/dashboard` inside the portal. |
| Notification bell | **PASS** → `/tutor/notifications` |
| Language selector | **PASS** present (combobox button) |
| Profile menu | **PASS**: Notifications → `/tutor/notifications`; Settings → `/tutor/settings` |
| Logout | present in the account menu (not exercised destructively here; covered by the auth specs) |
| Mobile drawer | **PASS**: opens, closes after navigation, SPA navigation, no horizontal overflow |
| Breadcrumbs | **Missing** on tutor pages (only the evaluation form has one). Not a defect for the sidebar pages; gap for deep pages (`/tutor/courses/:id/curriculum`, `/tutor/students/:id`, `/tutor/assignments/:id`). |
| Active item highlighting | Aliases in `portal-shell.tsx`: `/tutor/settings` → Profile & Settings; `/tutor/submissions`, `/tutor/evaluations` → Assignments; `/tutor/availability` → Class Schedule; `/tutor/performance` → Reviews & Ratings. The last one is questionable: **Student Performance** is `/tutor/progress` while `/tutor/performance*` pages highlight **Reviews & Ratings**. Reported, not yet changed. |

## 3. Link audit

- Dead buttons / 404s / redirect loops: **none found** in the 37 routes (no 404, no redirect, no error state).
- Wrong or missing hrefs: none for enabled items. Earnings has no href by design.
- Native `<a>` for internal navigation: none found on the audited routes (navigation counted as SPA; no document load observed in Back/Forward and sidebar tests).
- Full-page reloads: none during sidebar navigation. A hard load costs a `POST /identity/refresh` (httpOnly cookie → in-memory token); it is throttled to 20/min per instance, which I hit with rapid reloads in the harness only.
- `/tutor/progress` shows `Student <id prefix>` in place of names. **Correction (Phase 3): by design** (`studentLabel`, the analytics API names no student to a tutor); names are on `/tutor/students`. Not a defect, not changed.

## 4. Result summary

| Check | Result |
|---|---|
| All 11 enabled sidebar routes resolve and render real content | PASS |
| Earnings | PASS (honest, disabled) |
| Navigation is client-side | PASS |
| Logo target | FINDING (leaves portal) |
| Breadcrumbs | FINDING (absent on deep pages) |
| `/tutor/performance` highlights the wrong item | FINDING |
| Production navigation timing (< 1 s target) | **NOT TESTED** in production; local client navigation 26–106 ms to URL change, but time-until-usable in production is bounded by the modeled API chains in ROUTE-AUDIT, which are 4–31 s |
