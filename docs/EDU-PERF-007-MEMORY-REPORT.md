# EDU-PERF-007 — Memory and Resource Report

Local, production build of the web (`next start`), real API and PostgreSQL, 3,330-student tier. Raw data: `docs/evidence/EDU-PERF-007/after/memory-progress-xlarge-100cycles.json`,
`api-soak-xlarge*.json`, `cancel-obsolete-requests.json`, `interaction-*.json`.

## 1. Code review of the page (no listeners, timers or polling)

`apps/web/src/components/tutor/progress.tsx` has one piece of state (`page`), no `useEffect` that adds a listener or timer, no `setInterval`/`setTimeout`, no `refetchInterval`, and no manual event handler besides
button clicks. Data comes from `useApi` (TanStack Query). Unmounting leaves nothing to clean up, and a response arriving after unmount cannot set state because the component holds none for it.

Query cache: keys are `[user.id, path]`, one entry per visited page (25 rows ≈ 4 KB each), `gcTime: 30_000` so entries are dropped 30 s after the page is left. Before the change the cache held the whole roster
(1.76 MB at 3,330 students) for the global default `gcTime`.

## 2. Browser: repeated navigation (100 cycles)

Cycle: dashboard → students → progress → Next ×3 → Previous ×3 → dashboard; garbage collection forced at checkpoints.

| Measure | Result |
|---|---|
| JS heap after warm-up → after 100 cycles | 5.5 MB → 8.6 MB; growth decelerates after the first checkpoint (+1.14 MB) |
| DOM nodes | 736, constant at every checkpoint |
| Event listeners | 390, constant |
| Idle (no interaction) | heap flat |
| Slowest cycle | 3.3 s (full cycle, 5 navigations) |
| Requests per cycle | about 5 (507 over 100 cycles) — no accumulation |

Interpretation: constant nodes and listeners, a decelerating heap. The residual heap growth is consistent with warmed framework caches rather than a leak, but a 100-cycle trend is not a proof; I did not take
heap snapshots to attribute the remaining ~3 MB. Status: **no confirmed leak; residual growth NOT ATTRIBUTED**.

## 3. Browser: obsolete requests

With the API delayed by 600 ms and four rapid clicks on Next: the requests for pages 2, 3 and 4 were aborted (`net::ERR_ABORTED`); only page 5 completed; the page ended on "Page 5 of 134 · 3330 students"
with 25 rows. Status: PASS (the existing `AbortSignal` plumbing cancels superseded requests, no code was needed).

## 4. Browser: interaction cost

| Condition | INP | Median click | First visible feedback (median / max) |
|---|---|---|---|
| CPU 1× | 40 ms | 24 ms | 3.2 / 10 ms |
| CPU 4× | 112 ms | 48 ms | 21.5 / 34 ms |

Before the change the 4× CPU load showed 1,292 ms of main-thread blocking at 3,330 rows; after, 1–136 ms (two runs).

## 5. API process: soak (RSS)

One API process, page-1 requests over HTTP against the xlarge database:

| Requests so far | RSS |
|---|---|
| 0 → 300 | 154 → 161 MB |
| 300 → 1,800 | 161 → 180 MB |
| 1,800 → 5,800 | 180 → 226 MB (one step near 2,000 requests) |
| 5,800 → 8,800 | 226 → 227 MB |

Reading: a one-time step (V8/Prisma/connection warm-up) followed by a plateau across the last 3,000 requests (+1 MB). Not a leak by this evidence; I did not take a heap snapshot, so the cause of the step is
not attributed. The paged response is also far smaller than the old one (4 KB vs 1.76 MB), so per-request garbage fell by about 99.8%.

## 6. Results

| Item (task §6) | Status |
|---|---|
| Listeners / timers / polling on the page | none; PASS |
| Updates after unmount | no state to update; PASS |
| Query-cache growth | bounded: one 4 KB entry per visited page, 30 s `gcTime`; PASS |
| Large retained arrays | removed (25 rows instead of up to 3,330); PASS |
| Repeated-navigation growth (100 cycles) | nodes and listeners constant; heap decelerating, residual not attributed |
| API process memory | plateau after a one-time step; no snapshot |
| Fix required in scope | none beyond the payload reduction |
