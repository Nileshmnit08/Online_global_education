# EDU-PERF-005 — Tutor Analytics: Stage 1 Audit and Profile

Status: **Stage 1 (audit and profiling) complete. No application code was changed in this stage.** Stage 2 was approved and implemented locally; see docs/EDU-PERF-005-STAGE2-REPORT.md (before/after, tests, files). The findings below describe the code as it was at the end of stage 1.

Every number below is from a **throwaway local PostgreSQL with synthetic data** unless marked *modeled*. Nothing here was measured on production, no production data was read, and no production credentials were used. Raw measurements are in `docs/evidence/EDU-PERF-005/`.

## 1. Headline findings

1. **`GET /analytics/tutors/me/students` does not scale and has a hard failure.** One tutor with ~1,000 students / 10,000 enrolments takes **6.8 s in-process (3.5 s warm / 4.4 s cold over HTTP locally; 7.7 s / 10.1 s with a simulated remote DB)**, materialises 466k rows (77 MB) and grows the heap by ~200 MB to return a 524 KB response. At ~3,330 students / 72k submissions it **fails** with Prisma `too many bind variables in prepared statement, expected maximum of 32767, received 32768`. This was reproduced, not inferred. The break point is about 32.7k submissions across one tutor's students.
2. **The cost is row materialisation, not SQL.** At the large tier `getStudentSourceDataMany` is ≈ 99 % of endpoint time. Summed `EXPLAIN ANALYZE` execution is ≈ 660 ms; the rest is Prisma decoding and stitching ~466k rows into objects, and then reducing them in JavaScript to a handful of numbers per student. The JS overview mapping is ≈ 11 ms and JSON serialisation ≈ 3 ms.
3. **The web uses 6 of 14 returned fields** of the tutor learners endpoint (`studentId, hasSufficientData, overallPerformanceScore, overallCategory, courseCompletionPercentage, totalCoursesEnrolled`).
4. **Missing indexes make the per-course and per-student lookups scan.** Scratch-DB experiment: `student_course_enrolments` by `course_id` 316 ms → 4.0 ms with `(course_id, status)`; `examination_results` by `student_id` 149 ms → 8.3 ms with `(student_id)`. Both are proposals only; nothing was applied anywhere real.
5. **Adjacent (not analytics) findings found while profiling pages:** `/tutors/me/assignments/submissions` (my EDU-PERF-004 endpoint) returns 16.3 MB unpaginated at the large tier, and `/tutor/assignments` makes 48 API calls, of which 40 are one `/courses/:id` per course from `hooks/evaluation.ts:14`.

## 2. Endpoint inventory and consumers

All in `services/api/src/modules/learning-analytics/`. Roles: TUTOR, TEACHER, ACADEMIC_MANAGER, PLATFORM_ADMIN, SUPER_ADMIN.

| Route | Used by (web) | Fields used |
|---|---|---|
| `GET /analytics/tutors/me/students` | `useTutorLearners` → tutor dashboard, students, progress pages | 6 of 14 |
| `GET /analytics/tutors/me/course-learners` | `TUTOR_COURSE_LEARNERS` via `useTutorCourses` (every tutor course page) | course id, learner count, student ids |
| `GET /analytics/tutors/me/courses/:courseId` | `useCourseLearners` → course overview | per-learner overview |
| `GET /analytics/tutors/me/students/:studentId` | `useStudentDetail` → student detail page | full overview |

Tutor scope: a non-admin tutor sees only students enrolled on their own courses, restricted to their own course ids. Admin roles see the whole record. Tutor B requesting tutor A's student is refused (verified, 1 statement).

Not in the tutor scope but sharing the same service (notes only): parent endpoints call `getStudentSourceData` up to 4× per request in `getParentChildProgress`; admin `getAdminInstitutionOverview` and `recalculateAnalytics` loop per student (≈ 11 statements per student).

## 3. Data flow

`controller → service → repository.getStudentSourceData[Many] → build() per student`.

The repository loads full Prisma objects for: submissions (with the full `assignment` row and evaluations), exam results (with `attempt.examination` full rows), lesson progress, learning events (newest 500 per student), course progress, enrolments, memberships, class assignments and candidate assignments with targets. `build()` then reduces these to counts, averages and dates per student.

## 4. Measurements

### 4.1 Datasets (tutor `seed.tutor`, 40 courses)

| Tier | Students | Enrolments | Lesson progress | Events | Submissions | Exam results |
|---|---|---|---|---|---|---|
| small | 30 | 300 | 643 | 3,000 | 635 | 177 |
| medium | ~330 | 3,300 | 62,671 | 63,000 | 7,151 | 2,025 |
| large | 1,000 | 10,000 | 208,136 | 197,000 | 23,186 | 6,851 |
| xlarge | ~3,330 | 33,300 | 649k | 663k | 72k | — |

Caveat: the first large run partly inserted and was re-run, so the xlarge tier carries doubled enrolments (documented in `dataset-large.json`). The large tier was trimmed from xlarge. Synthetic data is uniform; real distributions will differ.

### 4.2 Endpoint cost, in-process harness (`connection_limit=1`, p50)

| Endpoint | small | medium | large | xlarge |
|---|---|---|---|---|
| `/analytics/tutors/me/students` | 123 ms, 18 stmts | 2–3.9 s | **6.8 s**, 18 stmts, 466k rows, 77 MB → 524 KB, +201 MB heap | **FAILS** (bind limit) |
| `/course-learners` | 4 ms | 25–40 ms | 83 ms | 190 ms |
| `/courses/:id` | 21 ms | 0.1–1 s | 370 ms (262 learners), 17 stmts | 622 ms (850 learners), 66 MB heap |
| `/students/:id` | 25 ms | 66–104 ms | 104 ms, 17 stmts | 159 ms |

Per-operation cost at the large tier (students endpoint):

| Operation | Rows | Size | Time |
|---|---|---|---|
| Submissions with full `assignment` and evaluations | 23,186 | 30 MB (~1.3 KB/row, assignment row repeated per submission) | ≈ 3.1 s |
| Learning-events window query | 197,000 | 18 MB | 1.76 s |
| Exam results with `attempt.examination` | 6,851 | 8 MB | 0.63 s |
| Lesson progress | 208k | 15 MB | 0.44 s |
| Course progress | 10k | 4 MB | 0.19 s |

The events and lesson-progress rows are only used to compute SUM, COUNT DISTINCT date and MAX per student. They can be aggregated in SQL.

### 4.3 HTTP, large tier

| Endpoint | Local API cold / warm | Simulated-remote DB cold / warm | Size |
|---|---|---|---|
| `/analytics/tutors/me/students` | 4.4 s / 3.5 s, 19 stmts | 10.1 s / 7.7 s | 537 KB |
| `/course-learners` | 85 ms | 0.5 s | 394 KB |
| `/courses/:id` | 179 ms | 3.0 s | 140 KB |
| `/students/:id` | 92 ms | 2.6 s | 1 KB |

"Simulated remote" is a local proxy adding 60 ms per chunk to model database distance; it is a simulation, not a production measurement.

### 4.4 Tutor workspace endpoints that feed the same pages (large tier)

| Endpoint | Local | Simulated remote | Stmts | Size |
|---|---|---|---|---|
| `/tutors/me/students` | 1.4 s | 2.7 s | 9 | 2.7 MB (10,000 records, no pagination) |
| `/tutors/me/assignments/overview` | 0.28 s | — | 7 | 63 KB |
| `/tutors/me/assignments/submissions` | 2.1 s | 3.2 s | 7 | **16.3 MB** (full objects, no pagination) |
| `/assignments` | — | — | 3 | 87 KB |

### 4.5 Browser cost (local web + local API, Edge, hard loads, large tier)

| Route | Usable | API calls | API KB | Main-thread blocking >50 ms | JS heap |
|---|---|---|---|---|---|
| `/tutor/dashboard` | 8.0 s | 12 | 19,557 | 1,484 ms | 49 MB |
| `/tutor/students` | **11.9 s** | 9 | 19,539 | **7,043 ms** | 48 MB |
| `/tutor/progress` | 5.8 s | 4 | 525 | 29 ms | 57 MB |
| `/tutor/courses` | 0.6 s | 14 | 443 | 0 | 66 MB |
| `/tutor/assignments` | 5.0 s | 48 | 16,101 | 231 ms | 109 MB |
| `/tutor/courses/:course` | 0.5 s | 10 | 543 | 0 | 16 MB |
| `/tutor/students/:student` | 0.6 s | 7 | 491 | 0 | 24 MB |

Final run shown; an earlier identical run gave dashboard 7.3 s, students 12.7 s / 7,154 ms blocking, assignments 4.4 s, so expect roughly ±10 % run-to-run variation. Heap figures are noisy (single hard load each) and should not be compared across routes.

The dashboard and students pages both download the 15.9 MB submissions payload and the 2.6 MB records payload; the dashboard only needs counts. Per-path call counts are stored in `pages-large-local.json` (`callsByPath`). `/tutor/assignments` makes **40 `/courses/:id` requests** (one per course) plus 8 others. They come from `useMany(ids.map(id => '/courses/' + id))` in `apps/web/src/hooks/evaluation.ts:14`, a course-name lookup that the tutor course list already provides.

## 5. Findings by category

### 5.1 Query consolidation / N+1
- Students endpoint: 18 statements. They are batched by student (no per-student loop), but each is a wide row load rather than an aggregate. Duplicated work: `tutorCourseIds` is resolved twice in `getTutorStudentsSummary` (directly and inside `listStudentIdsForTutor`). `lessonIds` are fetched first and then passed as an `IN (…)` list.
- Single-student paths: 17 statements per request.
- `useTutorCourses` / evaluation hooks: per-course `/courses/:id` fan-out (40 calls).
- Parent and admin paths: up to 4× repeated source loads and per-student loops (not profiled at scale, notes only).

### 5.2 Bind-parameter explosion (correctness risk)
`IN (…)` lists carry one parameter per row: 23,188 binds at large, 7,153 at medium. PostgreSQL via Prisma caps at 32,767. The tutors with ≥ ~32.7k submissions across their students get a 500 for the whole analytics page. Fix direction: join through course/student sets in SQL rather than ID lists, or chunk.

### 5.3 Payload and memory
- Nested `include` repeats the full `assignment` row (~1.3 KB) per submission and full `examination` rows per result.
- 466k rows / 77 MB are materialised to produce a 524 KB response; heap grows ~200 MB per request, which concurrently multiplies on a serverless instance.
- The web discards 8 of 14 fields.
- No pagination on `/tutors/me/students` (10,000 records, 2.7 MB) or `/tutors/me/assignments/submissions` (16.3 MB).

### 5.4 Indexes
Existing: `student_course_enrolments(student_id,status)` only; `examination_results(attempt_id)` only; `student_class_assignments` pk only; events `(student_id, occurred_at DESC)`; submissions `(assignment_id,student_id,attempt_number)` unique and `(student_id,submission_status)`.

| Index | Evidence | Already in PERF-002 proposal? |
|---|---|---|
| `student_course_enrolments(course_id, status)` | 316 ms → 4.0 ms (scratch, 1M rows) | `(course_id)` yes |
| `examination_results(student_id)` | 149 ms → 8.3 ms (scratch, 500k rows) | **no** |
| `student_class_assignments(student_enrolment_id)` | not measured | **no** |
| `student_course_progress(course_id)`, `examination_attempts(student_id)` | not re-measured here | yes |

Plans at the local tiers show sequential scans on events, lesson progress, submissions and results, but because all rows belong to one tutor that does not show index benefit; only the scratch experiment does. No index has been created on any real database. Applying any of them to production requires separate approval and a measured plan on production-like data.

### 5.5 Semantics that any rewrite must preserve
- Active days and last activity come from the newest 500 learning events per student, restricted to the tutor's courses. Active days = distinct UTC dates (`toISOString().slice(0,10)`). `consistencyPct = min(100, activeDays/7*100)`.
- Assignments: one entry per non-cancelled assignment. The newest attempt with `submittedAt` counts as submitted and supplies `isLate`. Graded = first attempt with a PUBLISHED evaluation; `publishedPercentage = Number(evaluations[0].percentage)`. A work-set assignment never opened and past due counts as not submitted.
- Exams: published results only, always `FORMAL_EXAM`, with `passStatus`.
- `subjectId` is always null; `subjectBreakdown` and `topicAssessments` are always `[]` (subject analytics is a stub today).
- `enrolledCoursesCount = courseProgress.length` (progress rows, not enrolments).
- `dataFreshnessAt = now`.
- Overview score weights default 40/30/20/10 and can be changed by an admin (in memory).
- Enrolment status sets differ between code paths (`ACTIVE, IN_PROGRESS, COMPLETED` vs. adding `ENROLLED` in the work-set query). The rewrite must keep each as-is or flag the difference to be decided, not silently unify.

### 5.6 Security and privacy review (read-only)
- Tutor scoping is enforced in the service via the tutor's own course ids; cross-tutor access to a student is refused (verified). No finding requiring a fix.
- Caching: responses are per-tutor private learner data. A shared or CDN cache is **not safe**. A short-lived in-process cache keyed by tutor id and invalidated by learner-activity events is possible but is stale-by-design for a "last activity" figure and is weak on serverless (instances do not share memory). Recommended default: **no response caching**; get the speed from aggregation and slimmer payloads first, then reconsider.

## 6. Proposed Stage 2 plan (not started; needs approval)

Ordered by value and risk:

1. **Regression safety net first.** Real-backend tests that pin the current outputs (the semantics in §5.5) at small and medium seeded data, plus authz tests (tutor B, student, anonymous). Compare old vs new output field-for-field before switching.
2. **Aggregate in SQL** for the students and course endpoints: per-student SUM/COUNT/MAX for lessons, events (newest-500 window, UTC dates), exams, course progress, and a latest-attempt assignment rollup. Replace `IN (ids)` with joins on the tutor's course set to remove the bind limit. Expected: from ~466k rows to ≈ 1k rows (one per student) at large.
3. **Slim the payload** to the fields the pages use; keep the existing fields on the single-student detail endpoint (additive-safe; do not remove fields other roles use without checking consumers).
4. **Resolve `tutorCourseIds` once** per request; share it between steps.
5. **Dashboard-lean endpoints:** counts for the dashboard instead of the 16 MB submissions list and 2.7 MB records list, and server paging for the full lists. Remove the 40 per-course `/courses/:id` calls (use the course list already loaded).
6. **Index proposals** (only if the aggregate rewrite still shows seq scans on production-like data): `examination_results(student_id)`, `student_class_assignments(student_enrolment_id)`, `student_course_enrolments(course_id,status)`, as a *proposed* SQL file, not applied.
7. **Caching:** skip unless step 2 is insufficient (see §5.6).

Risks: behaviour drift in the "newest 500 events" window and latest-attempt logic (mitigated by step 1); the PERF-004 submissions endpoint changes the contract the dashboard uses; Prisma raw SQL needs careful typing of numerics and dates (Decimal → Number, UTC dates).

### Modeled production impact (not measured)
Using the earlier model 0.40 s + ≈ 0.75 s per sequential database statement: 18 statements ≈ 14 s before row transfer, i.e. at or beyond the 15 s client timeout for a large tutor. Reducing the statement count and rows is the first-order win. This is a model from earlier sprints, not a production measurement.

## 7. Status of items

| Item | Status |
|---|---|
| Audit of endpoints, queries, payloads | PASS (done) |
| Local measurements at 4 scales | PASS |
| Bind-limit failure reproduced locally | PASS (confirmed finding) |
| Index benefit on scratch DB | PASS (scratch only) |
| Production measurements / production plans | NOT TESTED (no production access used by design) |
| Parent / admin analytics at scale | NOT TESTED (code review only) |
| Any code change, index, cache, deploy | NOT DONE (awaiting approval) |
| Real-backend regression tests for the rewrite | NOT STARTED (Stage 2) |
| Region change (`hnd1`) | recommended only, not changed |

## 8. How the numbers were produced
Throwaway PostgreSQL on localhost, built API (`services/api/dist`), an in-process harness using Prisma middleware and query events plus `EXPLAIN (ANALYZE)`, a local HTTP run with an optional delay proxy, and a Playwright page-cost script. Scripts live in the session scratchpad (not in the repo); outputs and dataset descriptions are in `docs/evidence/EDU-PERF-005/`.
