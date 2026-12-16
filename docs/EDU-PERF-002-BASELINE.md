# EDU-PERF-002 — Baseline

All measurements below were taken by this sprint on a **throwaway local PostgreSQL with synthetic data**. Nothing was measured against production or live Supabase, and no production credentials were used. Raw data: `docs/evidence/EDU-PERF-002/`.

## Why a simulation, and what it assumes

The reported timings (3.0 s, 2.7 s …) come from a deployment whose API reaches Supabase through the **transaction pooler with `connection_limit=1`**. Prisma then serialises every query on one connection, so *latency ≈ number of queries × database round trip*. Locally the same endpoints take 30–80 ms, so a local run cannot reproduce the report.

The rig therefore puts a TCP delay proxy between the API and PostgreSQL:

| Part | Setting |
|---|---|
| Database | Embedded PostgreSQL, throwaway DB `perf002`, synthetic seed (admin, 4 tutors with 40 published courses, 30 students, 300 enrolments, 32 published assignments, 3 parents) |
| Heavy user | 1 student with 3 000 synthetic notifications (1 500 read) |
| Round trip | Proxy adds 40 ms each way (**≈ 80 ms RTT — an assumption**, chosen so baseline numbers land near the reported ones) |
| API | NestJS production build, `connection_limit=1`, port 3010 ("sim") and an un-delayed copy on 3000 ("local") |
| Web | `next start` production build |

Same rig, same data, same scripts before and after (`m2.js` for endpoints, `cls2.js` for CLS). Cold = first call after an idle gap; warm = next 10 calls (350 ms apart), p50 / p95. "Queries" counts statements the API sent to PostgreSQL per call, from the server statement log, including auth.

## Baseline results (simulated remote DB)

| Endpoint | Cold ms | Warm p50 | Warm p95 | Queries | Payload |
|---|---:|---:|---:|---:|---:|
| `GET /admin/oversight/tutors` | 2 963 | 1 822 | 1 925 | 18 | 809 B |
| `GET /students/me/notifications` (typical student) | 5 242 | 2 934 | 3 053 | 28 | 18 KB |
| `GET /students/me/notifications` (heavy user) | 3 195 | 2 968 | 3 073 | 29 | 60 KB |
| `GET /students/me/notifications/unread-count` | 222 | 206 | 302 | 2 | 105 B |
| `GET /students/me/dashboard` | 2 819 | 2 017 | 2 121 | 20 | 4.7 KB |
| `GET /admin/oversight/summary` | 2 821 | 1 619 | 1 718 | 16 | 4.6 KB |
| `GET /learning/courses` | 2 235 | 1 220 | 1 340 | 12 | 5.4 KB |
| `GET /students/me/classes/summary` | 2 122 | 1 133 | 1 236 | 11 | 207 B |
| `GET /students/me/assignments` | 2 035 | 1 914 | 2 021 | 19 | 8.1 KB |

The reported failures reproduce in shape: oversight tutors ≈ 1.8–3.0 s, notifications ≈ 2.9 s, dashboard ≈ 2.0 s. Local (no delay) baseline for the same calls: 32–79 ms warm — evidence the cost is round trips, not CPU or SQL execution.

Files: `endpoints-baseline-sim.json`, `endpoints-baseline-local.json`, `sql-baseline-sim.json` (full statement list per endpoint).

## Baseline CLS (real Edge, production build, fresh browser context per run)

| Page | Viewport | Runs | Median | Max |
|---|---|---:|---:|---:|
| `/tutor/profile/edit` | desktop 1366×900 | 5 | **0.2152** | 0.2152 |
| `/tutor/profile/edit` | mobile 390×844 | 5 | **0.2297** | 0.2297 |
| `/student/dashboard` | desktop | 5 | 0.0583 | **0.1791** (runs 0.0275 · 0.0576 · 0.0583 · 0.1628 · 0.1791) |
| `/student/dashboard` | mobile | 5 | 0.0421 | 0.0421 |

The reported student-dashboard CLS of 0.149 sits inside the 0.03–0.18 spread seen here: the shift depends on whether the three data-driven blocks arrive before or after first paint.

File: `cls-baseline.json` (includes the shifting elements per run).

## Reported figures not re-measured

* "360 of 539 foreign keys lack a leading index" — recounted from the catalogue: **362** (see the FK audit; two have only a partial index).
* "All routes dynamic" — confirmed: `next build` reports 126 routes, all `ƒ`, 0 static.
* "73.5 ms → 1.06 ms scratch index benchmark" — not reproduced as such; a comparable seq-scan → index lookup measured 9–12 ms → 0.15–0.4 ms at 150 000 rows (see the migration proposal).

## Limitations

* The 80 ms RTT is an assumption, not a measured production figure.
* Synthetic data; shapes and counts are plausible, not production's.
* One machine, one run per label; no repeated-day variance.
* CLS is from a local production build with a local database: layout shifts depend on when data arrives, so absolute values on a remote network will differ (see CLS results for how this is handled).
