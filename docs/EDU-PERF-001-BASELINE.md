# EDU-PERF-001 — Baseline

## How this was measured (and what it is not)
- **Code under test:** the working tree on `main` at `e688a02` plus the uncommitted EDU-TUTOR-PROFILE-007 work (preserved untouched). Nothing was stashed or reset.
- **Builds:** production builds. Web: `next build` + `next start`. API: `nest build` + `node dist/main.js`. Browser: Microsoft Edge (Playwright), 1366×900.
- **Data:** a throwaway local PostgreSQL (embedded, 35 migrations) with synthetic data: 1 administrator, 3 tutors (one owns **40 courses**, each 2 modules / 3 lessons), **30 students, 300 course enrolments**, 3 parents. Assignments, exams, learning events and live classes were **empty**, so analytics paths are measured on enrolment data only; production volumes will be heavier.
- **No production measurements.** No production database, credentials or deployment were touched. The real Vercel↔Supabase latency was **not measured**.
- **Two environments**
  1. *Local*: API and database on the same machine (round trip ≈ 0). This isolates application behaviour: request counts, payloads, duplicate calls, query counts.
  2. *Simulated remote database*: a test-only TCP proxy adds ≈ **80 ms round trip** to the local database and the API runs with `connection_limit=1`. This mirrors the documented deployment (`docs/EDU-AUTH-003-DATABASE-RECOVERY-REPORT.md`: Supabase transaction pooler, port 6543, `pgbouncer=true&connection_limit=1`), but **80 ms is an assumption**, not a measurement. Treat those numbers as *relative* evidence of what a high-latency database does to query-heavy code.
- **Not measured:** serverless cold starts (the API ran as a long-lived Node process, so every number is warm). Lighthouse is not installed; "or equivalent" was done with in-page `PerformanceObserver` (FCP, LCP, CLS, long tasks, event timing) and navigation timing.
- **Rate limits during measurement.** The API limits `POST /identity/refresh` to 10/min per client, and a global 60 requests/min. Every hard navigation refreshes the session, so the crawl paced hard navigations 6.5 s apart; the global limit was raised (`THROTTLE_LIMIT=100000`) so measurement is not clipped. The first, un-raised run *did* hit HTTP 429 (see root causes).
- **Method:** `crawl.js` logs in once per role, then loads each page 3 times, recording per page: requests, summed request time, payload bytes, duplicate calls, settle time, LCP, FCP, CLS, TTFB; per endpoint: p50/p95/p99, status, size. Database query counts come from PostgreSQL's statement log (`log_min_duration_statement=0`).

## Baseline: pages (local, median of 3)

Full table: `docs/evidence/EDU-PERF-001/comparison-pages.md` (raw: `baseline-pages.json`).

| Page | API requests | Summed API time | API KB | Settled | LCP | CLS |
|---|---|---|---|---|---|---|
| tutor `/tutor/courses/:id/curriculum` | 47 | 22.3 s | 190 | 1884 ms | 1328 ms | 0.040 |
| tutor `/tutor/courses/:id` | 47 | 22.6 s | 190 | 1834 ms | 1276 ms | 0.003 |
| tutor `/tutor/dashboard` | 51 | 24.3 s | 299 | 1781 ms | 176 ms | 0.007 |
| tutor `/tutor/students` | 47 | 21.5 s | 280 | 1698 ms | 1188 ms | 0.000 |
| tutor `/tutor/courses` | 54 | 20.0 s | 303 | 1685 ms | 428 ms | 0.027 |
| tutor `/tutor/performance` | 48 | 18.0 s | 186 | 1547 ms | 192 ms | 0.008 |
| student `/student/dashboard` | 26 | 1.2 s | 39 | 903 ms | 144 ms | 0.179 |
| student `/student/courses` | 16 | 0.6 s | 21 | 867 ms | 288 ms | 0.022 |
| admin / parent / public pages | 1–10 | ≤ 0.5 s | ≤ 24 | 590–1046 ms | 72–324 ms | ≤ 0.085 |

"Summed API time" adds up the duration of every request; they overlap in the browser, so it is not wall time. It is the load placed on the server.

Every other page loaded in 0.6–1.1 s with 1–10 requests. LCP and FCP are below the 2.5 s target everywhere; the bottleneck is request volume and server work, not rendering.

## Baseline: database (same crawl)
**151,567 SQL statements** for one pass of 102 page loads. About 11,900 of each of the ~11 per-student analytics queries (`student_learning_events`, `course_lessons`, `student_course_enrolments`, `examination_results`, `assignment_submissions`, …): the same eleven queries run once per student per course per page view. Each is fast on a local database (0.03–0.13 ms), which hides the problem locally. Raw: `baseline-slow-queries.json`.

## Baseline: simulated remote database (80 ms round trip, one connection)
| Probe | Result |
|---|---|
| Lightest authenticated call (`unread-count`) | **516 ms** (about 6 sequential round trips; 4 of them are authentication) |
| Old tutor-page request pattern (list + 40 parallel per-course analytics calls) | **HTTP 503 after 48–55 s** (all three repetitions) |
| `GET /analytics/tutors/me/students` (30 students) | **503 after 16.7 s** |
| `GET /learning/courses` (student, 10 courses) | **10.7 s** |
| Student page: 10 parallel `GET /courses/:id` | 12.0 s |
| `GET /tutors/me/students` | 5.4 s |
| Admin `/admin/oversight/tutors`, student notifications, student dashboard | 3.3 s, 3.0 s, 2.3 s |

Raw: `simulated-remote-db-jwt-sequential.json` (page patterns, light endpoint) and `endpoint-sweep-simdb-before-latest.json` (22 endpoints). Both were taken **before** the authentication, batched-analytics, `learning/courses` and `tutors/me/students` fixes. The sweep already contained the tutor course-learners batch endpoint, so that one row is not a "before" value for the tutor-page fan-out; the fan-out itself is the "old pattern" row above.

> **Evidence note.** Two raw files from the very first crawl (the run that hit HTTP 429) were deleted by a careless `Remove-Item baseline-*.json` while I was re-running with pacing. The 429 finding is re-created from first principles in `throttle-old-pattern.json` (see Root Causes).
