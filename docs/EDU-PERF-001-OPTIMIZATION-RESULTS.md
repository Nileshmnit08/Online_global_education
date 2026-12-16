# EDU-PERF-001 — Optimization results

Method and limits: see BASELINE. Local = API and DB on one machine. "Simulated remote DB" = test-only proxy adding ~80 ms round trip, `connection_limit=1` (the 80 ms is an assumption). Everything is warm; cold starts were not measured. Full per-page table: `docs/evidence/EDU-PERF-001/comparison-pages.md`.

## Fixes
1. **One tutor course-learners endpoint** replaces one analytics call per course; tutor course list no longer fetches `/courses/:id` per course.
2. **Batched analytics reads** (`getStudentSourceDataMany`, `listStudentIdsByCourse`).
3. **Batched `/learning/courses`**, now also carrying subject, level and hours; student pages stop fetching each course.
4. **Single-query auth context** in the JWT guard (same validation, no caching).
5. **One lesson query** in `/tutors/me/students`.
6. **Search debounce** (350 ms) in messages and class lists.
7. **Taller loading states** (less layout shift).

## Local, warm, median of 3 (before → after)
| Page | Requests | Summed API time | API KB | Settled | LCP |
|---|---|---|---|---|---|
| tutor dashboard | 51 → 12 | 24253 → 725 ms | 299 → 149 | 1781 → 851 ms | 176 → 192 ms |
| tutor courses | 54 → 15 | 19973 → 758 ms | 303 → 153 | 1685 → 882 ms | 428 → 244 ms |
| tutor students | 47 → 8 | 21481 → 342 ms | 280 → 130 | 1698 → 850 ms | 1188 → 312 ms |
| tutor performance | 48 → 9 | 18020 → 254 ms | 186 → 36 | 1547 → 780 ms | 192 → 196 ms |
| tutor course detail | 47 → 9 | 22645 → 318 ms | 190 → 41 | 1834 → 798 ms | 1276 → 200 ms |
| tutor curriculum | 47 → 8 | 22343 → 225 ms | 190 → 41 | 1884 → 773 ms | 1328 → 204 ms |
| student dashboard | 26 → 16 | 1178 → 583 ms | 39 → 31 | 903 → 836 ms | 144 → 180 ms |
| student courses | 16 → 6 | 624 → 114 ms | 21 → 13 | 867 → 801 ms | 288 → 164 ms |
| student analytics | 18 → 8 | 745 → 237 ms | 21 → 13 | 882 → 798 ms | 144 → 160 ms |

Other pages (admin, parent, public, remaining tutor/student) were unchanged within noise (~0.7–0.9 s settled). Duplicate calls: 39 → 0 on tutor pages.

**Database statements for the same crawl:** 151,567 → 11,112 (−93%).
**Per-endpoint p95 (local, after):** all under 250 ms (login 247, `classes/summary` 235, `notifications` 194, `tutors/me/students` 190). Targets p50 < 200 ms and p95 < 500 ms are met locally.

## Simulated remote DB (80 ms RTT, one connection)
| Probe | Before | After |
|---|---|---|
| light authenticated endpoint | 516 ms | 216 ms |
| `analytics/tutors/me/students` | 503 at 16.7 s | 2.0 s |
| `learning/courses` | 10.7 s | 1.2 s |
| `tutors/me/students` | 5.4 s | 1.2 s |
| tutor page pattern (40 courses) | 503 after 48–55 s | ~1.8–2.0 s |

**Targets not met in the simulation:** several endpoints remain above 500 ms p95 (see ROOT-CAUSES R10). This is reported as a remaining bottleneck, not hidden.

## Interaction and layout
- Login button shows its busy state in 88–123 ms; "Add subjects" dialog opens in 85–138 ms (includes polling overhead), under the 100 ms feedback target at the low end and slightly above at the high end of the range; no INP measurement under real use was possible.
- Search: 7 typed characters in messages → 1 request (was 7).
- CLS: tutor courses 0.027 → 0.007; profile edit 0.273 → 0.215 and student dashboard 0.179 → 0.149, **both still above 0.1**.
- Bundles: largest chunks 224/162/142/127/110 KB raw; no oversized bundle, no bundle work done.

## Not improved / not measured
Cold starts; real network; INP in real use; Lighthouse scores (not installed; `PerformanceObserver` used); assignments/exams/learning-event data (tables empty in the seed, so analytics on production volumes will be heavier).
