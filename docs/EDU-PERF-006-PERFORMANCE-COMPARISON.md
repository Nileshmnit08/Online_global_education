# EDU-PERF-006 — Performance Comparison (before / after)

Environment for **every** number below unless marked *modeled*: local embedded PostgreSQL (127.0.0.1), local NestJS API,
local `next start`, Edge, hard load with empty cache, no network latency. Synthetic data. **Not production latency.**
Sample sizes are stated; where the baseline is a single run it says so (the baseline was measured before any code change and
the very large payloads make repeating it expensive; the direction and size of the gap is far outside run-to-run noise).

Raw files: `docs/evidence/EDU-PERF-006/{baseline,after,equivalence}/…`, `e2e-real.json`, `after/http-xlarge.json`,
`after/memory-browser-*.json`.

## 1. Browser: `/tutor/dashboard`

"Usable" = main heading visible and no "Loading…" status left. Blocking = sum over long tasks of (duration − 50 ms).

| Tier | Run | Usable | API calls | API KB | Largest KB | Blocking | JS heap | DOM nodes |
|---|---|---|---|---|---|---|---|---|
| small | before (n=1) | 647 ms | 12 | 928 | 694 | 0 ms | 17 MB | 492 |
| small | after (median of 3) | 330 ms | 8 | 43 | 19 | 0 ms | 20 MB | 492 |
| medium | before | 1,552 ms | 12 | 7,958 | 6,659 | 190 ms | 15 MB | 492 |
| medium | after | 389 ms | 8 | 43 | 19 | 0 ms | 20 MB | 492 |
| large | before | 9,197 ms | 12 | 19,557 | 15,880 | 1,102 ms | 53 MB | 492 |
| large | after | 391 ms | 8 | 43 | 19 | 0 ms | 20 MB | 492 |
| xlarge | before | 13,206 ms | 12 | 11,957 ¹ | 8,806 ¹ | 2,523 ms | 81 MB | 492 |
| xlarge | after | 735 ms | 8 | 43 | 19 | 0 ms | 20 MB | 492 |

¹ Under-reported: CDP could not read the 52 MB submissions body at xlarge. Service-level size is 52,744 KB.

After the change the dashboard's payload no longer grows with the data: **43 KB at every tier**; the summary itself is
**4.1 KB**. Usable time at xlarge is dominated by the summary's database time (see §3), not by transfer or rendering.

## 2. Browser: `/tutor/students`

| Tier | Run | Usable | API calls | API KB | Rows rendered | DOM nodes | Blocking | JS heap |
|---|---|---|---|---|---|---|---|---|
| small | before (n=1) | 631 ms | 9 | 909 | 30 | 1,839 | 55 ms | 24 MB |
| small | after (median of 3) | 379 ms | 4 | 60 | 25 | 1,604 | 0 ms | 14 MB |
| medium | before | 1,909 ms | 9 | 7,940 | 330 | 16,239 | 833 ms | 23 MB |
| medium | after | 393 ms | 4 | 60 | 25 | 1,604 | 0 ms | 14 MB |
| large | before | 9,638 ms | 9 | 19,539 | 1,000 | 48,399 | 6,840 ms | 68 MB |
| large | after | 392 ms | 4 | 60 | 25 | 1,604 | 0 ms | 14 MB |
| xlarge | before | 13,398 ms | 8 | 11,939 ¹ | 3,330 | 160,239 | 9,858 ms | 93 MB |
| xlarge | after | 584 ms | 4 | 60 | 25 | 1,604 | 0 ms | 21 MB |

The roster request is `GET /tutors/me/students/roster?page=1&pageSize=25` (58 KB). DOM and payload are now **constant in the
number of students**. Virtualisation was **not** added: with 25 rows per page the document is 1,604 nodes and there is no
measurable blocking, so it is not justified (sprint §6: "only if measured as justified").

Real-backend Playwright run on xlarge (`e2e-real.json`; includes the sign-in's own requests, so call counts are higher than
the table above): dashboard 8 calls, 43 KB, one summary request (4,108 bytes), no heavy endpoint; students 6 calls,
roster 59,770 bytes, 25 rows, 1,604 nodes; search typed one key at a time produced **1** request; tutor B saw 0 of tutor A's
25 visible students.

## 3. API: service level (the same statements Prisma issues, `connection_limit=1`)

| Endpoint | Tier | Statements | Wall p50 | DB time | Response |
|---|---|---|---|---|---|
| **Before** submissions | large / xlarge | 6 / 12 | 1,373 / 5,629 ms | 153 / 1,079 ms | 15,880 / 52,744 KB |
| **Before** students (records) | large / xlarge | 8 / 8 | 1,356 / 6,280 ms | 254 / 1,599 ms | 2,644 / 8,805 KB |
| **Before** overviews | large / xlarge | 2 / 2 | 828 / 2,680 ms | 916 / 2,429 ms | 524 / 1,756 KB |
| **After** dashboard summary | small / medium / large / xlarge | 2 | 16 / 45 / 82 / 299 ms | 11 / 42 / 80 / 281 ms | 4 KB |
| **After** roster page 1 (25) | small / medium / large / xlarge | 2 | 56 / 83 / 115 / 235 ms | 49 / 80 / 98 / 224 ms | 58 KB |
| After roster search / sort / filter | xlarge | 2 | 229–237 ms | 216–234 ms | ≤58 KB |

Statement count is constant (2: the tutor's course-id lookup, then one CTE statement that returns a single `jsonb` document).

## 4. API: HTTP latency, concurrency and API memory (xlarge, `after/http-xlarge.json`)

40 sequential warm requests per row after one warm-up; one client; loopback.

| Request | p50 | p95 | max | Response |
|---|---|---|---|---|
| dashboard summary | 226 ms | **257 ms** | 282 ms | 4,108 B |
| roster page 1, 25 rows | 234 ms | **257 ms** | 265 ms | 59,770 B |
| roster search | 150 ms | 176 ms | 179 ms | 6,050 B |
| roster sort=progress | 231 ms | 259 ms | 261 ms | 59,738 B |
| roster band+attention | 232 ms | 256 ms | 265 ms | 59,777 B |
| roster course filter | 276 ms | 297 ms | 300 ms | 59,734 B |
| roster page of **100** (not used by the UI) | 491 ms | **519 ms** | 530 ms | 227,616 B |

5 concurrent clients × 8 rounds (40 requests): summary p95 457 ms, roster p95 419 ms.
API process working set over 300 alternating requests: 671 → 668 MB (flat; see the memory report).

## 5. Sprint §10 targets — honest status

| Target | Result | Status |
|---|---|---|
| Dashboard summary API p95 < 500 ms | 257 ms local xlarge; 457 ms with 5 concurrent clients | **PASS (local)** |
| Student list API p95 < 500 ms | 257 ms for the 25-row page local xlarge; 519 ms for a 100-row page (UI never asks for 100) | **PASS (local, default page)**; max-size page is slightly over |
| LCP < 2.5 s | dashboard 176–236 ms, students 312–656 ms (local, all tiers) | PASS (local) |
| INP < 200 ms | not measured with real interaction timing | **NOT TESTED** (functional proxy: search, paging and filter produce one request and update within the test's polling; blocking time is 0 ms) |
| CLS < 0.1 | dashboard 0.016, students 0 | PASS |
| Action feedback < 100 ms | the table dims (`aria-busy`) and keeps the previous page on screen immediately; not timed with a precise stopwatch | **NOT TESTED** (precise timing) |
| No sustained memory growth | browser heap +1.14 MB over 100 round trips, decelerating; DOM nodes and listeners flat; API RSS flat | PASS (see memory report) |

**Production caveat (modeled, not measured).** On the real topology each sequential statement is a cross-region round trip
(about 0.75 s) on top of about 0.40 s of request overhead. Two statements per call models to about **1.9 s** per new endpoint,
against roughly **4.9 s** (6 statements) for the old submissions endpoint at large before counting the 16 MB transfer, and about
9.4 s (12 statements) at xlarge before the 52 MB transfer. So on today's topology the p95 < 500 ms target is **not expected to be
met in production** regardless of the SQL; it needs the region alignment and/or the single-statement variant listed as
out-of-scope candidates. The payload reduction (16–52 MB → 4 KB / 58 KB) is independent of that and holds everywhere.
