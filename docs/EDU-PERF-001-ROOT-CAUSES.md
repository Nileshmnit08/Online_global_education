# EDU-PERF-001 — Root causes

Priority: P0 = broken or failing under normal use; P1 = large measurable cost; P2 = noticeable, bounded; P3 = minor.

| # | Pri | Symptom | Root cause | Evidence | Status |
|---|---|---|---|---|---|
| R1 | P0 | Every tutor page issued 47–54 API requests, 18–24 s summed server time; a second page view in the same minute got **HTTP 429 on 20 of 41 requests**; 503 after 48–55 s on a remote database | The web client requested `/analytics/tutors/me/courses/:id` once per course (40 courses → 40 calls), each computing ~11 queries per learner | `baseline-pages.json`, `throttle-old-pattern.json`, `simulated-remote-db-*.json` | **Fixed**: one `GET /analytics/tutors/me/course-learners` (6 queries) plus a list that already carries course detail |
| R2 | P0 | `analytics/tutors/me/students` and per-course analytics: 503 at 16.7 s on a remote DB | 11 queries per student, all issued at once | `endpoint-sweep-simdb-before-latest.json` | **Fixed**: batched reads; 2.0 s in the same simulation (still above 500 ms: see R10) |
| R3 | P1 | `/learning/courses` 10.7 s (remote DB) | Sequential catalogue and lesson-count queries per course | same | **Fixed**: 1.2 s |
| R4 | P1 | Student pages: one `/courses/:id` request per enrolled course (16 → 6 requests on My Courses) | `useCourseSubjects` fetched each course for subject metadata | `comparison-pages.md` | **Fixed**: metadata is in `/learning/courses`; per-course fetch only for ids missing from it |
| R5 | P1 | Every authenticated request spent four sequential round trips in the JWT guard (516 → 216 ms on a remote DB) | Session, user and role lookups were separate | `simulated-remote-db-jwt-sequential.json` | **Fixed**: one query, same checks and messages, no cache |
| R6 | P1 | `/tutors/me/students` 5.4 s (remote DB) | One lesson query per course | same | **Fixed**: 1.2 s |
| R7 | P2 | Search boxes in messages and class lists sent a request per keystroke | No debounce | `search-debounce-check.json` | **Fixed**: 350 ms debounce; 7 typed characters → 1 request (messages, measured). Class filter uses the same hook; not exercised in the browser check (search box not found on the route tried) |
| R8 | P2 | Layout shift from short loading skeletons (profile edit 0.273, student dashboard 0.179, both over 0.1) | Skeleton heights smaller than the loaded content; sections mount after data | `comparison-pages.md` | **Partly fixed**: 0.215 and 0.149, **still above 0.1**. Remaining shifts come from sections that mount after their data |
| R9 | P2 | All routes are dynamic (`ƒ`), including public pages | No static/ISR rendering | `after-next-build.txt` | Not fixed (EDU-PERF-002; needs cache/invalidation design) |
| R10 | P2 | On a remote DB still slow: `/admin/oversight/tutors` 3.0 s (30 queries), student `notifications` 2.7 s (26, with a sync on the read path), `students/me/dashboard` 2.0 s (28), `admin/oversight/summary` 1.6 s, `classes/summary` 1.2 s | Many sequential queries; `connection_limit=1`; no `relationJoins` | `queries-per-endpoint-after.json`, `endpoint-sweep-simdb-after*.json` | **Not fixed** (EDU-PERF-002) |
| R11 | P2 | Refresh limited to 10/min per client, global 60/min | Rate limit is per IP/client, and every hard navigation refreshes | BASELINE | Not changed (security setting; review needed) |
| R12 | P3 | `GET /tutors/me/students` returns 81 KB, unpaginated | No pagination | `baseline-api.json` | Not fixed |
| R13 | P3 | 360 foreign keys without a leading index | Schema | `fk-index-audit.json` | **BLOCKED**: proposal only, needs approval |

## Not a cause
Bundle size (largest chunk 224 KB raw / 71 KB gzip), LCP/FCP (under 2.5 s everywhere), and local database speed (every endpoint p95 < 250 ms locally). Rendering was not the bottleneck; request volume and sequential round trips were.

## BLOCKED / cannot be done safely here
- Index migration: needs approval and production row counts.
- Real production latency, cold starts, INP under real use: no production access, not measured.
- Region co-location of API and database: infrastructure change.
