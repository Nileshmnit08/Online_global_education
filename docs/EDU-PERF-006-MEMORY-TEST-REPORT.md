# EDU-PERF-006 — Memory Test Report

Local only (Edge, local `next start`, local API, local PostgreSQL, xlarge tier = 3,330 students). Not production.
Normal garbage-collector fluctuation is **not** treated as a leak: browser heap was read **after two forced collections**
(`HeapProfiler.collectGarbage`), together with DOM node and JS event-listener counts from `Memory.getDOMCounters`.
Raw files: `docs/evidence/EDU-PERF-006/after/memory-browser-*.json`, `after/http-xlarge.json` (`apiMemoryTrend`).

## 1. Design choices that bound memory

| Item | Before | After |
|---|---|---|
| Client arrays | full submissions (up to 76,803 items), full student records (33,300), all overviews | one summary object (≈4 KB) and one page of 25 roster rows (≈58 KB) |
| Old page datasets | n/a (everything was resident) | the previous page is shown only until the next arrives (`keepPreviousData`); roster pages are dropped 30 s after nobody observes them (`gcTime: 30_000`) |
| Search typing | recomputed over the whole array per key | debounced (`useDebounced`), one request per pause; stale requests are aborted via `AbortSignal` |
| Timers / listeners | — | the only timer is the debounce, cleared by the hook's effect cleanup |
| Rows in the DOM | up to 3,330 | at most 25 |

## 2. Browser: repeated navigation (client-side, no reload)

One cycle = Dashboard → My students → Next ×3 (pages 2–4) → Previous ×3 → Dashboard.

| Run | Cycles | Heap at first checkpoint (after 5 cycles) | Heap at end | Growth | DOM nodes | JS listeners |
|---|---|---|---|---|---|---|
| `memory-browser-xlarge.json` | 30 | 7.36 MB | 7.96 MB | +0.60 MB | 731 → 731 | 387 → 387 |
| `memory-browser-xlarge-100cycles.json` | 100 | 7.43 MB | 8.57 MB | **+1.14 MB** | 731 → 731 | 387 → 387 |
| `memory-browser-xlarge-patient-30cycles.json` | 30 | – | 8.08 MB | +0.54 MB | 731 → 731 | 387 → 387 |

Reading of the 100-cycle series (heap after GC every 5 cycles): 7.43, 7.69, 7.76, 7.88, 7.96, 8.03, … 8.57, 8.59 MB. The slope falls
from about 0.1 MB per 5 cycles at the start to about 0.01–0.03 MB per 5 cycles at the end, and the heap is unchanged after
2.5 s idle (8.59 → 8.57). DOM nodes and event listeners are **exactly constant** from the first checkpoint to the last. I read
this as the query cache filling to its bounded working set (a few cached pages and widgets), not as a leak; I did not run a
heap-snapshot diff, so a few-KB-per-cycle retention cannot be fully excluded, but the deceleration and flat DOM/listeners
argue against it. For scale: before the change the page held 68–93 MB at large/xlarge.

Slowest full cycle: 1.5–3.1 s (about 12 interactions plus navigations).

## 3. Repeated requests (observation, not a defect)

Over 20–30 cycles the dashboard summary was requested only when stale (once per 30 s window: 3–6 times in total), not once per
visit. `classes/summary` and `classes?tab=today` are requested on every dashboard visit; that is the existing
`refetchOnMount: 'always'` choice of the classes widgets, out of scope.

Roster pages are served from the cache within the 30 s freshness window when a user waits for each page (checked by a probe:
revisiting pages 1–4 across a dashboard round trip issued 0 requests in cycles 2–7). When my test driver clicked faster than a page
could load (≈100 ms apart), the abandoned request was aborted by design (so it is not cached) and the page was fetched again on
the next visit, which is why the stress runs show about 2 roster requests per page per cycle. After the 30 s window
a background revalidation that is interrupted by the next click leaves that entry stale and it is revalidated on its next visit.
This is the cost of aborting abandoned requests; the alternative (letting every abandoned request finish) would waste more
bandwidth, so I left it. Requests per cycle in the stress runs: 5.9–7.6.

## 4. API process

300 alternating summary/roster requests against the xlarge database (`http-xlarge.json`): working set
671 → 670 → 670 → 670 → 666 → 668 → 668 MB, 668 MB after 1.5 s idle. **Flat.** (The API process holds the Prisma engine
and a prior test load, hence the 670 MB baseline; the figure is the trend, not the absolute.)

Service-level Node heap growth per request (`heapPeakGrowthMB`) is reported as 0 for the new endpoints. Caveat: that sample is taken
on a timer and the event loop is busy in synchronous work, so the figure is a lower bound and I do not claim "zero heap".
The old endpoints' figures (7 MB large, 22 MB xlarge for submissions, 11/26 MB for records) were from the same harness.

## 5. Verdict

| Check | Result |
|---|---|
| No unbounded client arrays | PASS (≤25 rows, ≈4 KB summary) |
| Old page datasets not retained | PASS (placeholder released; 30 s `gcTime`) |
| Timers/listeners cleaned up | PASS (listeners 387 → 387, nodes 731 → 731 over 100 cycles) |
| No sustained browser heap growth | PASS with the stated caveat (+1.14 MB over 100 cycles, decelerating; no heap-snapshot diff) |
| No sustained API memory growth | PASS (flat over 300 requests) |
| Soak longer than 100 cycles / 300 requests, heap snapshots | **NOT TESTED** |
