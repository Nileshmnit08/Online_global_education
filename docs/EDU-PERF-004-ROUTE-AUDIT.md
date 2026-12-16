# EDU-PERF-004 — Tutor Portal Route Audit (Phase 1, baseline)

Status: **Phase 1 diagnosis. No source code changed when these numbers were taken** (HEAD `775ae13`).

## How the numbers were produced (and what they are not)

| Source | What it is | Trust |
|---|---|---|
| Browser route audit (Edge via Playwright, production `next build`/`next start`, real API, real PostgreSQL, throwaway DB) | HTTP status, DOMContentLoaded, "usable" time, LCP, API calls with status, duplicates, JS errors, JS bytes, DB statements per route (counted from the PostgreSQL statement log) | **Measured**, local, no network delay |
| Per-endpoint SQL statement counts (38 tutor GET endpoints; plus the write paths in `docs/evidence/EDU-PERF-004/workflows-baseline-local.json`) | Counted from the PostgreSQL log | **Measured** |
| "Modeled prod" column | `0.40 s + 0.75 s × sequential DB statements` | **Model, not a measurement of tutor routes.** Calibrated from public, unauthenticated production endpoints (see REGION-AUDIT). It is an upper bound that assumes statements run one after another. It cannot be verified for authenticated tutor routes without a production login, which I will not create on live Supabase. |

"Usable" = no `main .animate-pulse` skeleton and no in-flight `/api/v1` request for 400 ms. A skeleton is not counted as loaded.

DB time per statement is milliseconds locally (PERF-002 plans). **Round trips, not execution time, dominate.** I therefore do not report a separate "DB time" figure per route: the only honest DB metric is statement count × round-trip cost. Bundle size is the same for every route (see FRONTEND-AUDIT).

Server-side per-route API/DB wall-clock in production: **NOT TESTED** (needs authenticated production access or Vercel/Supabase logs; BLOCKED).

## Route matrix (every tutor route found; 37 URLs)

Priority rule: P0 = modeled chain over the 15 s client timeout, or ≥30 API calls; P1 = modeled > 5 s; P2 = > 3 s; P3 = rest.

| Route | Local usable (ms) | API calls | DB stmts | Critical-path endpoint (stmts) | Chain stmts | Modeled prod (s) | JS gz KB | Priority |
|---|---:|---:|---:|---|---:|---:|---:|---|
| /tutor/dashboard | 419 | 41 | 338 | /assignments (34) then /assignments/:id/submissions (7) | 41 | 31.1 ⚠ >15 s timeout | 209 | P0 |
| /tutor/assignments | 487 | 45 | 382 | /assignments (34) | 41 | 31.1 ⚠ | 210 | P0 |
| /tutor/assignments/pending | 420 | 42 | 362 | /assignments (34) | 41 | 31.1 ⚠ | 207 | P0 |
| /tutor/students | 504 | 38 | 309 | /assignments (34) | 41 | 31.1 ⚠ | 203 | P0 |
| /tutor/students/:id | 405 | 38 | 339 | /analytics/tutors/me/students/:id (50) | 50 | 37.9 ⚠ | 204 | P0 |
| /tutor/performance | 404 | 39 | 299 | /assignments (34) | 41 | 31.1 ⚠ | 218 | P0 |
| /tutor/performance/courses | 498 | 38 | 285 | /assignments (34) | 41 | 31.1 ⚠ | 218 | P0 |
| /tutor/performance/trends | 342 | 38 | 282 | /assignments (34) | 41 | 31.1 ⚠ | 218 | P0 |
| /tutor/evaluations | 370 | 42 | 357 | /assignments (34) | 41 | 31.1 ⚠ | 206 | P0 |
| /tutor/progress (Student Performance) | 250 | 4 | 35 | /analytics/tutors/me/students (21) | 21 | 16.1 ⚠ | 197 | P0 |
| /tutor/courses/:id | 339 | 9 | 112 | /courses/:id/content (28) | 28 | 21.4 ⚠ | 204 | P0 |
| /tutor/courses/:id/curriculum | 341 | 8 | 89 | /courses/:id/content (28) | 28 | 21.4 ⚠ | 206 | P0 |
| /tutor/courses/:id/preview | 320 | 9 | 95 | /assignments (34) | 34 | 25.9 ⚠ | 204 | P0 |
| /tutor/courses | 357 | 15 | 98 | /tutors/me/courses (13) | 13 | 10.2 | 211 | P1 |
| /tutor/profile | 283 | 5 | 37 | /tutors/me/courses (13) | 13 | 10.2 | 203 | P1 |
| /tutor/messages | 234 | 5 | 29 | /tutors/me/courses (13) | 13 | 10.2 | 208 | P1 |
| /tutor/assignments/:id | 235 | 6 | 45 | /courses/:id (13) | 13 | 10.2 | 207 | P1 |
| /tutor/classes (+ `?tab=` today/upcoming/completed/cancelled) | 264–306 | 6 | 37–42 | /tutors/me/classes/summary (12) | 12 | 9.4 | 206 | P1 |
| /tutor/classes/history, /upcoming | 282–285 | 6 | 37–39 | /tutors/me/classes/summary (12) | 12 | 9.4 | 206 | P1 |
| /tutor/live-classes | 238 | 5 | 35 | /tutors/me/classes/summary (12) | 12 | 9.4 | 202 | P1 |
| /tutor/classes/create | 235 | 4 | 23 | /tutors/me/classes/options (10) | 10 | 7.9 | 204 | P1 |
| /tutor/profile/edit (expertise) | 353 | 9 | 38 | /tutors/me/profile (10) | 10 | 7.9 | 213 | P1 |
| /tutor/assignments/new | 206 | 4 | 22 | /tutors/me/assignments/options (9) | 9 | 7.2 | 200 | P1 |
| /tutor/classes/calendar, /tutor/availability | 240–286 | 4–5 | 24–32 | /tutors/me/availability (7) | 7 | 5.7 | 208–211 | P1 |
| /tutor/courses/new | 252 | 5 | 20 | /tutors/me/courses/options (6) | 6 | 4.9 | 206 | P2 |
| /tutor/settings, /settings/notifications, /settings/security | 205–252 | 4–5 | 15–17 | /users/me/profile (5) | 5 | 4.2 | 212 | P2 |
| /tutor/notifications | 239 | 4 | 23 | /users/me/profile (5) | 5 | 4.2 | 212 | P2 |
| /tutor/reviews | 204 | 5 | 19 | /users/me/profile (5) | 5 | 4.2 | 212 | P2 |
| /tutor/earnings | 202 | 3 | 14 | /users/me/profile (5) | 5 | 4.2 | 197 | P2 |

**Route files that exist but were NOT measured in the baseline (NOT TESTED; need seeded detail ids, will be covered in the Phase 3 Playwright suite):** `/tutor/courses/:id/materials`, `/tutor/courses/:id/students`, `/tutor/students/:id/{progress,attendance,assignments,examinations,activity}`, `/tutor/submissions/:id`, `/tutor/submissions/:id/evaluate`, `/tutor/evaluations/:id`, `/tutor/reviews/:id`, `/tutor/classes/:id`, `/tutor/classes/:id/manage`.

Machine-readable: `docs/evidence/EDU-PERF-004/route-matrix-baseline.json`, `routes-baseline-local.json`.

Notes on columns:
- "Local usable" is dominated by Edge + local CPU, not by the network. It shows the **frontend is not the bottleneck locally** (≤ 0.5 s); it does not predict production.
- The shell itself (every route) makes 3 calls: `POST /identity/refresh`, `GET /users/me/profile` (5 statements, display name) and `GET /students/me/notifications/unread-count` (2 statements). These run in parallel with page data.
- The two "P0, ≥30 API calls" families (dashboard/assignments/students/performance/evaluations/pending/students:id) all call `useTutorSubmissions()`.

## Local correctness result (all PASS)

- Every route returned HTTP 200, no redirects, no 404/error/"not found" state rendered.
- No uncaught JS exceptions, no console errors, no failed same-origin API call. (A 429 on `POST /identity/refresh` appeared only when I hard-reloaded faster than 20/min; that is a limit of the audit harness plus the throttle, see API-AUDIT.)
- No duplicate identical requests inside a route.
- LCP (local, cold cache): 112–336 ms for every route. Good, but local-only and not representative of a production network.

## Root causes ranked

1. **Statement count × cross-region round trip** (API function in Washington DC `iad1`, database pooler in Tokyo). See REGION-AUDIT.
2. **`useTutorSubmissions()` N+1**: one `GET /assignments` (34 statements) followed by up to 30 `GET /assignments/:id/submissions` (7 statements each) on 9 tutor pages.
3. **Endpoints with 10–50 statements** where 1–4 would do (`/assignments`, `/analytics/tutors/me/students/:id`, `/courses/:id/content`, …).
4. Whole-cache `invalidateQueries()` after each mutation, which refetches all active heavy queries.
5. No `loading.tsx`/`error.tsx` segment fallbacks, no per-widget isolation: one slow call holds the whole page in a skeleton.
