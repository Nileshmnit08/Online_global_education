# EDU-PERF-007 — Performance Comparison (before / after)

**Every number below is local** (embedded PostgreSQL on 127.0.0.1, local API and `next start`, Edge, HTTP cache disabled, synthetic data) unless it is marked
*modeled*, *unauthenticated production* or *NOT TESTED*. Local numbers carry no network latency and are **not production figures**.
Each browser cell is the **median of 3 hard loads** with the worst in brackets (4 for the second 4×-CPU run, 2 for the empty tutor). For tiers where the API was restarted, the first load is the first
request after that start (a cold process), which is why "worst" is so much larger than the median before the change. "Slowest call" is the median, over the runs, of each run's slowest API call
(`summ7.js` output over `baseline/` and `after/`). For the two-run empty-tutor row it is the mean of the two runs.
Raw files: `docs/evidence/EDU-PERF-007/{baseline,after}/…`, `e2e-real.json`, `mutation-check.txt`, `api-jest-output.txt`.

## 1. Browser, `/tutor/progress`

| Tier | Run | Shell visible | Usable | Worst usable | API calls | API KB | Largest call | Slowest call | Blocking | DOM nodes | Rows |
|---|---|---|---|---|---|---|---|---|---|---|---|
| small (30) | before | 211 ms | 471 ms | 1,693 | 4 | 17 | 16 KB | 168 ms | 0 | 397 | 30 |
| small | **after** | 130 ms | **294 ms** | 356 | 4 | **5** | 4 KB | 104 ms | 0 | 378 | 25 |
| medium (330) | before | 215 ms | 694 ms | 3,424 | 4 | 175 | 173 KB | 446 ms | 0 | 1,897 | 330 |
| medium | **after** | 136 ms | **294 ms** | 422 | 4 | **5** | 4 KB | 115 ms | 0 | 378 | 25 |
| **large (1,000)** | before | 295 ms | 1,481 ms | **9,079** | 4 | 525 | 524 KB | 1,119 ms | 25 ms | 5,247 | 1,000 |
| large | **after** | 149 ms | **344 ms** | **428** | 4 | **5** | 4 KB | 167 ms | 0 | 378 | 25 |
| **xlarge (3,330)** | before | 450 ms | 4,563 ms | **15,485** | 4 | 1,758 | 1,756 KB | 4,019 ms | 259 ms | 16,897 | 3,330 |
| xlarge | **after** | 125 ms | **271 ms** | **386** | 4 | **5** | 4 KB | 107 ms | 0 | 378 | 25 |
| xlarge, no students | before / after | 130 / 173 ms | 225 / 275 ms | 227 / 342 | 4 / 4 | 1 / 2 | – | 39 / 61 ms | 0 / 0 | 243 / 243 | 0 / 0 |
| xlarge, **slow 4G** (1.6 Mbps, 150 ms RTT) | before | 1,925 ms | 4,875 ms | 4,935 | 4 | 1,758 | 1,756 KB | 2,907 ms | 141 ms | 16,897 | 3,330 |
| xlarge, slow 4G | **after** | 1,751 ms | **2,176 ms** | 2,193 | 4 | **5** | 4 KB | 223 ms (`/identity/refresh`) | 0 | 378 | 25 |
| xlarge, **4× CPU** | before | 429 ms | 4,133 ms | 4,233 | 4 | 1,758 | 1,756 KB | 2,293 ms | **1,292 ms** | 16,897 | 3,330 |
| xlarge, 4× CPU, run 1 | after | 744 ms | 1,416 ms | 1,466 | 4 | 5 | 4 KB | 332 ms | 136 ms | 378 | 25 |
| xlarge, 4× CPU, run 2 | after | 379 ms | 706 ms | 825 | 4 | 5 | 4 KB | 181 ms | 1 ms | 378 | 25 |

Notes
* The API-call count (4) is unchanged: `/identity/refresh`, `/users/me/profile`, `/students/me/notifications/unread-count` and the page's one data call. What changed is that the data call went
  from the whole roster (1,758 KB at xlarge) to one page (3.9 KB).
* The two after-runs under 4× CPU differ by 2× (1,416 vs 706 ms usable): the first was run while other measurements were using the same machine. Both are reported; the baseline for that
  condition (4,133 ms) is 3–6× slower than either.
* Under slow 4G the remaining 1.75 s to show the shell is the page's JavaScript download plus several round trips at 150 ms, **not** this page's data; the data arrives 0.2 s after the shell.
  The spec's "shell under 1 second" is therefore met locally (125–173 ms) and **not met under emulated slow 4G** (1.75 s). That is not caused by this page and was not changed.
* LCP equals first contentful paint on this page (152–172 ms unthrottled after; 1,788 ms slow 4G). CLS is 0 before and after.
* React re-renders: the production build has no profiler. The proxy I could measure is DOM mutation batches per load: **7 before, 7 after**; the page has no state besides the page number, so
  no unnecessary rerender exists to remove. NOT MEASURED directly.

## 2. API: service level (the same code the controller calls, `connection_limit=1`, 8 warm runs)

| Tier | Run | Statements | Wall p50 | DB time | Response |
|---|---|---|---|---|---|
| small | before (full list) | 2 | 66 ms | 54 ms | 16 KB |
| small | **after** (page 1 of 25) | 2 | 67 ms | **21 ms** | 4 KB |
| medium | before | 2 | 228 ms | 217 ms | 173 KB |
| medium | **after** | 2 | 87 ms | **67 ms** | 4 KB |
| large | before | 2 | 610 ms | 584 ms | 524 KB |
| large | **after** | 2 | 119 ms | **133 ms** | 4 KB |
| xlarge | before | 2 | 2,927 ms | **3,424 ms** | 1,756 KB |
| xlarge | **after** | 2 | **59 ms** | **51 ms** | 4 KB |
| xlarge | after, page 67 (a middle page) | 2 | 60 ms | 67 ms | 4 KB |
| xlarge | after, page of 100 | 2 | 268 ms | 262 ms | 15 KB |

The statement count is unchanged (2: the tutor's course ids, then one aggregate); what changed is how many students the aggregate works on. DB time is not strictly monotonic across tiers
(21 → 67 → 133 → 51 ms) because the planner chooses different join strategies per database; every value is far below the full list's cost. DB time includes only PostgreSQL's execution as reported by Prisma.

## 3. API: HTTP, xlarge (3,330 students), 40 sequential warm runs per row (8 for the old list), one client, loopback

| Request | p50 | p95 | max | Bytes |
|---|---|---|---|---|
| **new**: page 1 of 25 | 50 ms | **77 ms** | 84 ms | 3,911 |
| new: a middle page (25) | 48 ms | 75 ms | 89 ms | 3,881 |
| new: the last page (25) | 39 ms | 56 ms | 74 ms | 885 |
| new: page of 100 (not used by the UI) | 176 ms | 192 ms | 198 ms | 15,231 |
| old: the full list `/analytics/tutors/me/students` | 1,808 ms | 2,229 ms | 2,229 ms | 1,798,279 |
| new: page 1, 5 concurrent clients × 8 rounds (40 requests) | 79 ms | 107 ms | 109 ms | – |

## 4. Sprint §9 targets

| Target | Result | Status |
|---|---|---|
| Page shell visible < 1 s | 125–173 ms locally, all tiers | **PASS locally**; **not met under emulated slow 4G (1.75 s)** — JavaScript download, not this page |
| Essential progress data usable < 1.5 s locally | 271–344 ms at 30 → 3,330 students; 386–428 ms for the first request after a process start; 706–1,416 ms with a 4× CPU throttle | **PASS locally** (before: 4.6 s median / 15.5 s cold at 3,330) |
| API p95 < 500 ms locally | 77 ms (page of 25, xlarge); 192 ms (page of 100); 107 ms with 5 concurrent clients | **PASS locally** (before: 2,229 ms) |
| LCP < 2.5 s | 152–172 ms locally; 1,788 ms on slow 4G | PASS |
| INP < 200 ms | worst click 40 ms (112 ms with 4× CPU), 12 interactions (`after/interaction-*.json`) | PASS locally |
| CLS < 0.1 | 0 | PASS |
| Action feedback | first DOM change after a click: median 3 ms, max 10 ms (21 / 34 ms with 4× CPU) | PASS locally |

## 5. Production

| Item | Status |
|---|---|
| Authenticated page and API timings | **NOT TESTED** (no production credentials; no accounts created on the live database) |
| Unauthenticated initial route response (`GET /tutor/progress`, 4 runs) | 200, 41,499 B, 566–1,340 ms total from this machine, `x-vercel-cache: MISS`, served `bom1 → iad1`; the same for every route I tried — not specific to this page and not changed |
| Modeled API time, 2 sequential statements on `iad1` ↔ Tokyo | about 1.9 s + execution. Before: ≈ 2.5 s (1,000 students) to ≈ 5.3 s (3,330) + the 0.5–1.8 MB transfer. After: ≈ 2.0 s + 4 KB. |

**Honest reading:** locally the endpoint's cost went from growing with the roster to being flat, and the payload from 1.8 MB to 4 KB. On the real topology the two sequential statements
(about 1.5 s of the model) are untouched, so I expect production to improve by the execution time (0.6–3.4 s at 1,000–3,330 students) and the transfer, **not** to reach a sub-second page until the
statements are co-located with the database or merged into one. That expectation is modeled, not measured; do not read it as a production result.
