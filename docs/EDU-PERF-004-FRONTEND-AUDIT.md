# EDU-PERF-004 — Tutor Portal Frontend Audit (Phase 1, baseline)

Evidence: `docs/evidence/EDU-PERF-004/routes-baseline-local.json`; code reads of `apps/web/src`.

## 1. Architecture as found

| Area | Finding |
|---|---|
| Layout | `app/tutor/layout.tsx` = `<PortalGuard portal="tutor">`; the shell (`PortalShell`) is persistent across tutor pages. Good. |
| Rendering class | Root layout reads `cookies()`/`headers()` (locale), so **all 126 routes are dynamic**. Tutor pages are client components that fetch after hydration (authenticated, user-private). Static/ISR is not applicable to private tutor pages; the PERF-002 decision not to convert the root layout stands. |
| Session | In-memory access token + httpOnly refresh cookie; every hard load does `POST /identity/refresh` first, then `/users/me/profile`. All data queries wait for `status === 'authenticated'` (`useApi` `enabled`). So the data waterfall is: HTML → JS (≈ 200 KB gz) → refresh → data. |
| Data layer | `useApi` (React Query), key `[user.id, path]` (per-user cache, no cross-user leakage), `staleTime` 30 s, retry once unless 4xx/TIMEOUT. Cancellation: `signal` is passed, so outdated requests are aborted. |
| Boundaries | **No `loading.tsx` / `error.tsx` anywhere under `app/tutor`.** Loading and error are handled per component (`Query`, `LoadingState`, `ErrorState` with retry). A render exception in any tutor page falls through to the root error handling. |
| Code splitting | No `next/dynamic` / `React.lazy` in the web app. Every route ships **≈ 197–218 KB gzip (≈ 683–744 KB raw) of JS**, practically identical per route: one monolithic shared chunk set. |
| Breadcrumbs | Absent on tutor pages. |
| Polling | See §4. |

## 2. Bundle size (measured, `encodedBodySize` of JS resources, cache disabled)

| Route family | gz KB | raw KB |
|---|---:|---:|
| Smallest: `/tutor/progress`, `/tutor/earnings` | 197 | 683 |
| Typical | 203–213 | 700–734 |
| Largest: `/tutor/performance*` | 218 | 744 |

Spread is 21 KB gzip across 37 routes, i.e. route-level splitting is not happening; shared code dominates. Reducing it needs bundle analysis (Phase 2 candidate: lazy-load charts/heavy dashboards; not yet analysed, so no claim about which dependency is responsible).

## 3. Request fan-out (the dominant frontend problem)

`apps/web/src/hooks/tutor.ts` → `useTutorSubmissions()`:

1. `GET /assignments` (34 statements; see API-AUDIT).
2. then **one `GET /assignments/:id/submissions` per non-draft assignment**, capped by `MAX_ASSIGNMENTS = 30` (source comment: "the API has no tutor-wide submission list").

Used by: dashboard, assignments, students, performance (×3 tabs), evaluations, assignments/pending, students/:id. Measured: **38–45 API calls and 282–382 DB statements per page**.

Consequences beyond latency:
- **API throttle.** The default per-IP limit is `THROTTLE_LIMIT=60` per 60 s (`services/api/.env.example`; my local rig raised it, so this was *not* reproduced locally). One dashboard load = 41 calls, so two tutor page loads in a minute exceed 60 and return 429 if production uses the default. Production's actual value: **NOT VERIFIED** (no dashboard access). Per-instance in-memory throttling on serverless makes this unpredictable.
- Browsers cap ~6 parallel connections per origin, so 30 requests run in ~5 waves.
- **Silent truncation:** with > 30 assignments the page shows partial data (`truncated` flag exists; the UI impact was not audited).
- Each parallel request is a separate serverless invocation with its own auth statement(s) and DB connection.

Other fan-outs: `/tutor/assignments/:id` calls `/courses/:id` several times; `/tutor/profile/edit` loads 9 endpoints (38 statements) including four public catalogue lists.

## 4. Polling / background requests (audited)

| Where | Interval | Notes |
|---|---|---|
| `components/classes/list.tsx`, `detail.tsx`, `live-classes.tsx` summary | 60 s | `refetchOnMount: 'always'` |
| `components/live-classes.tsx` list | 30 s | |
| `components/communications/inbox.tsx` (list and thread) | 20 s (`REFRESH_MS`) | `refetchOnMount: 'always'` |

React Query's default `refetchIntervalInBackground: false` means these **pause while the tab is hidden**; I did not change that and did not add WebSockets (no measured benefit). Still each tick on `/tutors/me/classes/summary` costs 12 statements (≈ 9 s of modeled production latency), which is wasteful; fix is to cut the statement count, not the interval.

## 5. Mutation behaviour (workflow audit, frontend side)

| Workflow | Finding |
|---|---|
| Expertise save (`components/tutor/account/expertise.tsx`, `submit`) | **Sequential loop**: one `POST /tutors/me/expertise` per selected subject (12 statements each), awaited one after another; then `invalidateQueries()` (everything). N subjects ⇒ N × ~9.4 s modeled. Failure of one does not abort the rest and is reported (good), but there is no batch endpoint. A busy flag prevents double submit (good). |
| Course create (`components/tutor/course/builder.tsx`) | One `POST /tutors/me/courses` (18 statements ≈ 13.9 s modeled, **near the 15 s timeout**); then `invalidateQueries()` refetches every active query. "Submit for approval" first saves a draft if none exists, then submits (sequential). `savedCourse` prevents a second create for the same session (duplicate protection OK). |
| Assignment wizard (`components/tutor/assignments/wizard.tsx`) | Student search is **not debounced**: every keystroke fires `GET /tutors/me/assignments/eligible-students` (9 statements ≈ 7.2 s modeled). Create-and-publish = `POST /assignments` (10 statements) then `POST …/publish` (9 statements), sequential, ≈ 15 s modeled, over the timeout when run end to end; then `invalidateQueries()`. Failure between the two leaves a DRAFT (acceptable, but reported only generically). |
| Success claims | The UI shows success only after the API confirms (checked in the three flows above). Not changed. |
| Non-idempotent retry | `retry` is limited to idempotent queries; mutations are not auto-retried (React Query default for mutations is 0). OK. |

## 6. Defects found

1. `/tutor/progress` ("Student Performance") renders `Student <first 8 characters of the id>` instead of a name. **Correction (Phase 3): this is by design, not a defect.** `studentLabel(id)` is deliberate privacy behaviour ("the API names no student to a tutor") on the analytics endpoints; the names that a tutor is allowed to see are served by `/tutors/me/students` and are shown on `/tutor/students`. Left unchanged.
2. Dashboard greeting falls back to the account e-mail address when no display name is set (`Welcome, perfmxpjipbd-tutor@example.test!` in the seeded data).
3. Logo links to the public home page rather than `/tutor/dashboard`.
4. Active-item highlighting maps `/tutor/performance*` to Reviews & Ratings instead of Student Performance.
5. No `loading.tsx` / `error.tsx`; no breadcrumbs on deep pages.

## 7. Core Web Vitals

| Metric | Result | Source |
|---|---|---|
| LCP | 112–336 ms local, all routes | measured, local; production NOT TESTED (needs authenticated production run; LCP elements are text rendered after data, so production LCP will be bounded by API chains) |
| CLS | Re-measured in Phase 3, see EDU-PERF-004-OPTIMIZATION-RESULTS.md | measured, local |
| INP | Button feedback measured in PERF-002 (< 100 ms); not re-measured in baseline | Phase 3 |
