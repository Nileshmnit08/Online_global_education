# EDU-PERF-007 — Audit: Tutor Progress Page (`/tutor/progress`)

Baseline: `main` at `c6a732b` (EDU-PERF-006, pushed). Nothing in this sprint is committed, pushed or deployed.
Local numbers come from a throw-away embedded PostgreSQL (port 54329) with synthetic data, a local API and a local `next start`, Edge, hard
loads with the HTTP cache disabled, no network latency unless a run says otherwise. They are **not production figures**. Anything about
production is labelled *modeled*, *unauthenticated* or *NOT TESTED*. Raw evidence: `docs/evidence/EDU-PERF-007/`.

## 1. What the page is

There is no `app/tutor/progress` directory. `/tutor/progress` ("Student Performance" in the sidebar) is the `progress` entry of the dynamic
route `apps/web/src/app/tutor/[section]/page.tsx` (client component). Before this sprint it rendered `StudentProgress`:

```
useApi('/analytics/tutors/me/students')   →   Card "My students"   →   Table(Student | Category | Performance | Completion)
```
one request, no paging, no search, no filter, no sort, one `<tr>` per student. A student is named by the first 8 characters of the ID **by design**
(the analytics API deliberately names no student to a tutor; names live on `/tutor/students`; recorded in EDU-PERF-004).

## 2. Audit checklist (spec §2)

| # | Item | Finding |
|---|---|---|
| 1 | Page implementation | One component, one query, one table (above). No other data, no polling, no timers, no listeners. |
| 2 | Requests on load (large tier, warm) | `/identity/refresh` (296 ms after navigation start) → in parallel `/users/me/profile`, `/students/me/notifications/unread-count`, **`/analytics/tutors/me/students`** (1,119 ms, **524 KB**). 4 calls, 525 KB. |
| 3 | Sequential requests that could run in parallel | The only sequence is refresh → the three calls. The page's data call cannot start before the session is established (`useApi` is `enabled` only when authenticated). That is the app's auth design, shared by every page, and was **not** changed. |
| 4 | Duplicate calls / refetches | None. One request per resource; TanStack Query de-duplicates identical keys (`[user?.id, path]`). |
| 5 | Hooks, keys, state | `useApi` with a stable key; no state, no effects. Nothing to fix. |
| 6 | Backend path | `LearningAnalyticsController.getTutorStudents` → `getTutorStudentsSummary` → `listCourseIdsForTutor` (1 statement) + `getStudentOverviewAggregates` (1 raw SQL statement over **all** the tutor's students) → `overviewFromInputs` for each. 2 statements, but the second does the work for every student: **DB time 54 / 217 / 584 / 3,424 ms** at 30 / 330 / 1,000 / 3,330 students. |
| 7 | Downloads full records for aggregated figures? | It downloads an **overview of 14 fields per student** (weights, freshness date, learning minutes, active days, submission rate, …) and the page uses **3 of them** plus the ID. 16 / 173 / 524 / 1,756 KB. |
| 8 | Pagination / filtering / sorting / payload | None of the three; payload and time grow with the roster. No cap on the response. |
| 9 | Expensive JS / rerenders | Rendering N rows is cheap per row (5 DOM nodes): 25 ms blocking at 1,000 students, 143–319 ms at 3,330 unthrottled, **1.0–1.3 s at 3,330 with a 4× CPU throttle**, 16,897 DOM nodes. No state, so no unnecessary rerenders (DOM mutation batches: 7 per load, identical before and after). |
| 10 | Versus EDU-PERF-005/006 | PERF-005 stage 2 cut the **statement count** (17–20 → 2) and the memory of this endpoint; it did not bound its **execution time** or **payload**, which both still grow with the roster. PERF-006 built bounded, paged endpoints for the dashboard and `/tutor/students`; this page was out of its scope and still used the unbounded list. The "5.8 s → 1.6 s" in the PERF-005 report is this page at the 1,000-student tier on a warm, local API; it is reproduced below (1.48 s median) but it is not what a first request or a larger roster costs. |

## 3. Measured baseline (3 hard loads per tier; median, worst)

| Tier (students) | Usable (median) | Worst (first load after API start) | API KB | Slowest call | Blocking | DOM nodes |
|---|---|---|---|---|---|---|
| small (30) | 471 ms | 1,693 ms | 17 | 168 ms | 0 | 397 |
| medium (330) | 694 ms | 3,424 ms | 175 | 446 ms | 0 | 1,897 |
| **large (1,000)** | **1,481 ms** | **9,079 ms** | 525 | 1,119 ms | 25 ms | 5,247 |
| **xlarge (3,330)** | **4,563 ms** | **15,485 ms** | 1,758 | 4,019 ms | 259 ms | 16,897 |
| xlarge, tutor with no students | 225 ms | 227 ms | 1 | 52 ms | 0 | 243 |
| xlarge, slow 4G (1.6 Mbps down, 150 ms RTT) | 4,875 ms | 4,935 ms | 1,758 | 3,109 ms | 141 ms | 16,897 |
| xlarge, 4× CPU throttle | 4,133 ms | 4,233 ms | 1,758 | 2,309 ms | **1,292 ms** | 16,897 |

"Usable" = the "My students" card is visible **and** the first row (or the empty state) is in the DOM and no "Loading…" status is left. "Worst" is
the first request after the API process started: 8.8 s of the 9.1 s at large and 15.2 s of the 15.5 s at xlarge were that one request; the same request
took 1.1 s and 4.0 s on the next load. This is a cold-process cost (first query on a fresh Prisma pool and database cache) and is visible locally; it is
the same shape as a serverless cold start in production, which I could not measure.

Page shell (the card title) is visible at **295 ms (large) and 450 ms (xlarge)** before the data arrives, so the page already showed its shell first; the
sprint's under-1-second shell target holds locally and is not what made the page slow.

## 4. Root cause

**One unbounded request.** The page needs 25-ish rows to be useful but asks for the overview of every student. The database does the work of every student
(a statement whose time grows faster than linearly: 584 ms at 1,000, 3,424 ms at 3,330), the API serialises all of it (14 fields × N), the browser downloads
it (up to 1.8 MB) and renders N rows. The measured slow step is the API call: 1,119 of 1,481 ms at large, 4,019 of 4,563 ms at xlarge, 8,752 of 9,079 ms for a cold start.

What it is **not**: not a request waterfall, not duplicate requests, not a render problem at ordinary CPU, not the page shell, not the JavaScript bundle.

## 5. Production, what is known (spec: do not claim production gains from local tests)

| Item | Status |
|---|---|
| Initial route response (unauthenticated GET of `https://online-global-education-web.vercel.app/tutor/progress`, 4 runs from this machine) | HTTP 200, 41,499 B, 566–1,340 ms (first run), `x-vercel-cache: MISS`, `cache-control: no-store`, served `bom1 → iad1`. Every route I tried (`/tutor/dashboard`, `/tutor/reviews`, `/login`) behaves the same (335–690 ms), so it is a platform-wide rendering choice (all routes are dynamic `ƒ` in the build), **not specific to this page**. Recorded as a candidate, not changed. |
| Authenticated page and API timings in production | **NOT TESTED.** I have no production credentials and did not create accounts on the live database. |
| Modeled production API cost of the endpoint | Browser → `bom1` → API `iad1` → Supabase pooler (Tokyo): about 0.40 s + 0.75 s per sequential statement (earlier sprints' model): 2 statements ≈ 1.9 s **plus** the execution time of the statement. Before: 1.9 s + 0.6 s (1,000 students) or + 3.4 s (3,330). After: 1.9 s + about 0.05–0.13 s. Modeled, not measured. |

## 6. Out of scope (recorded as candidates)

1. Region alignment (`bom1`/`iad1`/Tokyo): the two sequential statements remain about 1.5 s of the modeled production time.
2. Folding the `listCourseIdsForTutor` lookup into the SQL (single statement) — duplicates the shared access rule.
3. Platform-wide dynamic rendering of every route (≈0.35–0.7 s of HTML response from `iad1` for a page that needs none of it).
4. On slow 4G the shell appears at 1.75 s because of the JavaScript download (about 200 KB gzip per route, EDU-PERF-004), not because of this page.
5. Showing student names here (privacy-by-design decision, not a performance matter).
6. A search box on this page (not requested; see the implementation report for the trade-off of paging a list with no search).
