# EDU-PERF-001 — Database audit

All measurements are against a **throwaway local PostgreSQL** with synthetic data (see BASELINE for limits). No production database was touched. **No index, migration or schema change was created.**

## 1. Statement volume (the main finding)
One pass of the 102-page crawl issued **151,567 SQL statements** before the fixes and **11,112** after (−93%). Individual statements were fast (0.03–0.13 ms locally); the cost is count × round trip. At an assumed 80 ms round trip with `connection_limit=1`, 11 sequential queries cost about 0.9 s. Raw: `baseline-slow-queries.json`, `after-final-slow-queries.json`.

## 2. N+1 patterns found
| Where | Pattern | Status |
|---|---|---|
| `GET /analytics/tutors/me/students`, `/courses/:id` | ~11 queries per student, all fired at once | **Fixed** (`getStudentSourceDataMany`: one batched `findMany` per table; newest 500 events per student by a window query) |
| `GET /learning/courses` | catalogue + lesson-count queries per course, sequential | **Fixed** (`getCourseCatalogueItems`, `countRequiredLessonsByVersion`) |
| `GET /tutors/me/students` | one lesson query per course | **Fixed** (one `courseLesson.findMany`) |
| JWT guard | session, user, roles, sequential: 4 round trips on every request | **Fixed** (`findAuthContext`, one query; same checks, nothing cached) |
| `/admin/oversight/tutors` (30 queries), `students/me/notifications` (26, includes sync on a read), `students/me/dashboard` (28), `admin/oversight/summary` (24), `classes/summary` (19) | many sequential queries | **Not fixed** (EDU-PERF-002) |

Per-endpoint query counts after the fixes: `queries-per-endpoint-after.json`.

## 3. Index audit (`fk-index-audit.json`)
- 539 foreign keys; **360 have no index with the key as leading column**; 50 of those are on tables the app reads in hot paths. Notable: `student_course_enrolments.course_id`, `examination_results.student_id`, `examination_attempts.student_id`, `live_classes.course_id`, `student_course_progress.course_id`, `student_learning_events.course_id`, `student_lesson_progress.lesson_id`, `student_class_assignments.class_id` / `student_enrolment_id`, `courses.tutor_id` / `subject_id` / `education_level_id`, `assignments.tutor_id`, `tutor_subject_expertise.*`.
- **Query plans** (`query-plans.json`): on the small local data set every plan is a sequential scan, which is correct for tiny tables, so the plans alone do not justify any index. Indexes were therefore **not added blindly**.
- **Experiment** (`index-experiment-enrolments.json`): on a scratch table in the throwaway database (600,000 rows, 40 courses), filtering by `course_id` took **73.5 ms without and 1.06 ms with** an index. The table was dropped afterwards. This shows the effect at scale; it does not prove production needs it. Production row counts are unknown.

### Proposal (needs approval; nothing created)
Create, after checking production row counts and `pg_stat_user_tables` / `EXPLAIN (ANALYZE, BUFFERS)` on the real data, and using `CREATE INDEX CONCURRENTLY` outside a transaction:
1. `student_course_enrolments (course_id)` (tutor analytics, course-learner lists)
2. `student_learning_events (student_id, course_id)` (check the existing index first)
3. `examination_results (student_id)`, `examination_attempts (student_id)`
4. `live_classes (course_id)`, `courses (tutor_id)`, `assignments (tutor_id)`
Each adds write cost and storage; review each against measured need. Applying them is a production migration and is **BLOCKED pending explicit approval**.

## 4. Connection pool and Supabase configuration
- Documented deployment: Supabase transaction pooler (`aws-0-ap-northeast-1.pooler.supabase.com:6543`), `?pgbouncer=true&connection_limit=1`. With one connection per API instance, queries from one request queue behind each other, so **query count translates directly into latency**. That is why the batching fixes matter more in production than locally.
- Not verified: the API's region against the database region (no production access); real round-trip time. The 80 ms used in simulation is an assumption.
- Prisma 5.20; the `relationJoins` preview is not enabled, so nested `include`s run as sequential queries. Candidate for EDU-PERF-002 (needs its own regression run).
- Recommended review (not changed): `connection_limit`, `pool_timeout`, and whether the API and database share a region.

## 5. Safety
- Batched reads keep every scope filter (tutor ownership, course assignment). `verification-results.json` shows another tutor gets an empty result and the old per-course endpoint still returns 403 for a foreign course.
- No destructive SQL was run; the only DDL was on scratch objects in the throwaway database.
