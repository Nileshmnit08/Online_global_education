# EDU-PERF-001 — API audit

NestJS API, production build (`nest build`), against the throwaway PostgreSQL. Numbers are from the browser crawl (`*-api.json`: p50/p95/p99, status, bytes per endpoint), the endpoint sweeps under a **simulated** 80 ms database round trip with one connection (`endpoint-sweep-*.json`), and per-endpoint query counts from the PostgreSQL log (`queries-per-endpoint-after.json`). See BASELINE for what these are and are not.

## Slowest endpoints — baseline (local, browser crawl, p95)
| # | Endpoint | n | p50 | p95 | p99 | Status | Bytes | Cause |
|---|---|---|---|---|---|---|---|---|
| 1 | `GET /analytics/tutors/me/courses/:id` | 760 | 571 ms | 919 ms | 1019 ms | 200 | 4.2 KB | called once per course per page (see F1); each computes ~11 queries per learner |
| 2 | `GET /learning/courses` | 13 | 143 | 343 | 343 | 200 | 4.3 KB | sequential per-course queries |
| 3 | `GET /tutors/me/students` | 10 | 174 | 270 | 270 | 200 | **81 KB** | one lesson query per course; unpaginated |
| 4 | `GET /tutors/me/classes/summary` | 16 | 43 | 258 | 258 | 200 | 207 B | 13 queries |
| 5 | `POST /identity/login` | 4 | 212 | 243 | 243 | 200 | 1 KB | password hashing (expected) |
| 6 | `GET /analytics/tutors/me/students` | 7 | 211 | 241 | 241 | 200 | 16 KB | ~11 queries per student |
| 7 | `GET /students/me/classes` | 10 | 37 | 234 | 234 | 200 | 129 B | |
| 8 | `GET /tutors/me/classes` | 13 | 80 | 227 | 227 | 200 | 128 B | |
| 9 | `GET /students/me/learning-activity` | 4 | 70 | 220 | 220 | 200 | 100 B | |
| 10 | `GET /students/me/classes/summary` | 10 | 39 | 211 | 211 | 200 | 207 B | 19 queries |

p99 equals p95 where fewer than 20 samples exist; no p99 claim is made for those. With a local database every endpoint is already under the 500 ms p95 target; the targets are exceeded only under load (rows 1) or a remote database (below).

## Under a simulated remote database (80 ms round trip, one connection)
| Endpoint | Before | After | Queries (after) |
|---|---|---|---|
| `GET /analytics/tutors/me/students` | **503 at 16.7 s** | 2.0 s | 21 |
| `GET /learning/courses` | **10.7 s** | 1.2 s | 12 |
| `GET /tutors/me/students` | 5.4 s | 1.2 s | 12 |
| light call (`notifications/unread-count`) | 516 ms | **216 ms** | 3 |
| `GET /tutors/me/courses` | 1.6 s | 1.3 s | 13 |
| `GET /tutors/me/profile` | 1.3 s | 1.0 s | 10 |
| Old tutor-page pattern (list + 40 parallel analytics calls) | **503 after 48–55 s** | still 503/37 s if used — no page uses it now | — |
| New tutor-page pattern (list + course-learners) | 2.5 s (before the auth fix) | **1.8–2.0 s** | 13 + 6 |

Still slow (not fixed, see ROOT-CAUSES backlog): `/admin/oversight/tutors` 3.0 s (30 queries), `/students/me/notifications` 2.7 s (26 queries, includes a sync on the read path), `/students/me/dashboard` 2.0 s (28 queries), `/admin/oversight/summary` 1.6 s (24), `/tutors/me/classes/summary` 1.2 s (13).

## Findings

### A1 — P0: per-course analytics fan-out (and its rate-limit side effect)
Each tutor page asked `GET /analytics/tutors/me/courses/:id` for every course. Each call lists the course's students and runs the full student overview (about eleven queries) for each. For 40 courses × ~7.5 students that is ~3,000 queries to show a number.
The **global limit is 60 requests/min per client**, so a second page view inside the same minute was partly refused: with default limits, **20 of 41 requests returned HTTP 429** on the second view (`throttle-old-pattern.json`). The new pattern used 6 requests with no 429.
*Fix:* `GET /analytics/tutors/me/course-learners` (tutor-scoped; same roles) returns `{courses:[{courseId, learnerCount, studentIds}]}` in 2 queries. The per-course endpoint is unchanged and still authorised the same way.

### A2 — P0: per-student fan-out inside the analytics endpoints
`getTutorStudentsSummary` and `getTutorCourseAnalytics` computed every student's overview with `Promise.all`, i.e. 11 queries × students, all at once. On one pooled connection with a remote database this exceeded the pool wait and returned 503.
*Fix:* `getStudentSourceDataMany(studentIds, courseIds)` reads every student's rows in a fixed number of queries (about fifteen, whatever the student count) and builds each overview through the same `build` function as before. Per-student event history keeps its "newest 500" rule via a window function. Work-set targeting (`STUDENT`, `COURSE_ENROLMENT`, `ACADEMIC_GROUP`, `CLASS`) is applied in memory with the same rules. Verified equal to the one-by-one path on real data (`tutor-workspace.db.spec.ts`, scoped / unscoped / empty course lists). Queries for the whole `analytics/tutors/me/students` request with 30 students: ≈ 330 (eleven per student, by construction) → **21 measured**, including authentication and course lookup.

### A3 — P1: `GET /learning/courses` made 1 + 5 + modules queries per enrolled course, one course at a time
*Fix:* `getCourseCatalogueItems(ids)` (one `findMany`, same include and mapping) and `countRequiredLessonsByVersion(ids)` (2 queries). The response gains three optional fields (`subjectName`, `educationLevelName`, `estimatedHours`) and is otherwise identical; `totalModules` now comes from the catalogue's module count for the same published version. Parity checked against `/courses/:id` for all 10 courses.

### A4 — P1: authentication costs four sequential database round trips on every request
`JwtStrategy.validate` read the session, then the user, then the user's role assignments, then the roles (Prisma loads nested relations one level at a time). Three of the four queries serialise even if parallelised on a one-connection pool: running them in parallel gave **no** measurable gain (516 → 508 ms), so that attempt was dropped.
*Fix:* `findAuthContext(sessionId, userId)` reads session, user and live roles in **one** query. Same checks, same order, same error messages; roles still honour "active and not expired"; deleted users still count as absent; **nothing is cached**, so a logout or suspension is refused on the very next request (verified: logout then request → 401). Every endpoint drops by about 300 ms at an 80 ms round trip.

### A5 — P1: `GET /tutors/me/students` ran one lesson query per course
*Fix:* one query for all courses' required lessons, grouped by published version. 5.4 s → 1.2 s (simulated), 12 queries. The response is unchanged (still 81 KB; pagination needs a contract change, see backlog).

### A6 — P2: other observations (not changed)
- `GET /students/me/notifications` and `unread-count` run a "sync if stale" step on a GET (26 queries on the list). Worth moving off the read path.
- `GET /admin/oversight/tutors` — 30 queries for three tutors: per-tutor queries.
- `classes/summary` — 13 to 19 queries for a count.
- Global limit 60/min and refresh limit 10/min per client: see FRONTEND F8.
- No caching was added anywhere. Public catalogue endpoints could be cached; that needs explicit invalidation rules first.

## Security and contract notes
- New endpoint: anonymous → 401; student → 403; another tutor → 200 with **no** courses; the assigned tutor → exactly their 40 courses and 300 learners (`verification-results.json`).
- Existing per-course analytics still returns 403 to a tutor who is not assigned to the course.
- All response changes are additive. No field was removed or renamed.
