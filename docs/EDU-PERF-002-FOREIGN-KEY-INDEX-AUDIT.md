# EDU-PERF-002 — Foreign-key index audit

Every foreign key in the schema was catalogued from `pg_constraint` on a freshly migrated database (migrations 0001–0035, 261 tables), checked against `pg_index`, matched with how the API queries it, and — for uncovered keys on tables big enough to matter — timed with `EXPLAIN (ANALYZE, BUFFERS)` before and after a trial index. **No index was created on any shared or production database.**

Full per-key records (all 539): `docs/evidence/EDU-PERF-002/fk-audit-full.md`, `fk-audit-full.csv`, `fk-classification.json`. Raw experiments: `fk-experiments.json`.

## Totals

| Measure | Count |
|---|---:|
| Foreign-key constraints | **539** (all single-column; 178 tables) |
| Have an index with the FK column leading (plain or composite, non-partial) | 177 |
| Uncovered (no usable leading index) | **362** (360 with no index at all + 2 with only a partial index) |

The sprint brief said 360; the extra two are `academic_group_memberships.group_id` and `notifications.user_id`, whose only leading index is partial.

### Classification

| Class | Count | Meaning |
|---|---:|---|
| **INDEX_REQUIRED** | **11** | Used by API queries (hot endpoint, ≥ 2 Prisma call sites, or raw SQL) **and** ≥ 5× faster **and** ≥ 2 ms saved at 15 000–150 000 rows |
| ALREADY_COVERED | 177 | A non-partial index already leads with the column (composites count) |
| LOW_PRIORITY | 20 | Used, ≥ 3× faster at scale, but the absolute gain (≈ 1–26 ms at 150 000 rows) or the usage is small; revisit with production row counts |
| NEEDS_INVESTIGATION | 10 | Could not be sized here (table too small, column all NULL, or partial-only) — see below |
| NOT_RECOMMENDED | 321 | No query in the API filters on it (audit/actor/reference columns), table is small, or < 2× benefit |

**Recommended: 11. Already covered: 177. Not recommended: 321** (plus 20 low-priority and 10 to investigate, none of which is proposed).

## Method and evidence

1. **Catalogue** – constraints, referenced table/columns, `ON DELETE` action, every index definition on the table (`fk-classification.json → existingIndexes`).
2. **Usage** – a scan of `services/api/src` for Prisma `where` blocks and raw SQL naming the column, plus the SQL statements of 26 hot endpoints captured from the server log (`sql-hotpaths.json`).
3. **Scale** – a throwaway database `perf002_scale` filled with synthetic rows: 150 000 for hot tables, 15 000 for the rest. FK values are spread over 500 parent ids, so a lookup of the most frequent id returns ≈ 30–300 rows — plausible, not production's distribution.
4. **Plan evidence** – for each uncovered key on a table with ≥ 1 000 rows: median of 3 `EXPLAIN (ANALYZE, BUFFERS)` runs of `select * from t where fk = <most frequent value>`, parallel workers off, before and after a trial `CREATE INDEX`; build time and index size recorded; the trial index dropped again.
5. **Write overhead** – on the 12 largest tables, a 100 000-row bulk insert into an index-free copy, with and without one extra single-column index: **+18 % to +77 %** insert time (e.g. `assignments.institution_id` +18 %, `assignments.tutor_id` +22 %, `courses.category_id` +77 %). This is why unqueried FKs are not indexed "just in case".
6. **Index usage statistics** – the brief asks for `pg_stat_user_indexes` / `pg_stat_user_tables` evidence. On a synthetic scratch database those counters only reflect the test workload, so they were **not** used to justify any index; the per-key `EXPLAIN` plans above are the evidence. Real usage statistics from production are an input this audit does not have, and the proposal should be re-checked against them before it is approved (see Limitations and the migration proposal).

## The 11 recommended indexes

Measured at 150 000 rows (certificates: 15 000); lookup of the most frequent value; median ms; *after* plan = `Bitmap Heap Scan > Bitmap Index Scan` on the new index for all eleven (`migration-validation-scale.json`).

| Foreign key | Existing indexes (none lead with it) | Before ms | After ms | × | Why it is queried |
|---|---|---:|---:|---:|---|
| `group_subjects.course_id` | primary key only | 9.34 | 0.37 | 25 | tutor course access, tutor courses/students, analytics |
| `group_subjects.group_id` | primary key only | 9.14 | 0.22 | 43 | group → subjects |
| `group_subjects.instructor_id` | primary key only | 10.29 | 0.21 | 48 | tutor course access (`tutorCourseIds`, `tutorTeachingStats`) |
| `group_instructors.group_id` | `(instructor_id, status)` | 9.31 | 0.22 | 42 | group → instructors |
| `student_course_enrolments.course_id` | `(student_id, status)` | 11.30 | 0.23 | 49 | learners per course, tutor students, oversight counts |
| `tutor_subject_expertise.course_id` | `(tutor_id)`, unique `(tutor_id, …)` | 11.52 | 0.24 | 48 | course → tutors |
| `live_classes.course_id` | `(tutor_id, scheduled_start_at)` | 11.08 | 0.31 | 35 | classes of a course |
| `student_course_progress.course_id` | unique `(student_id, course_id, …)` | 10.58 | 0.24 | 44 | tutor student analytics |
| `student_module_progress.module_id` | unique `(student_id, module_id)` | 10.19 | 0.24 | 42 | module completion |
| `examination_attempts.student_id` | `(examination_id, student_id)`, unique `(examination_id, student_id, attempt_number)` | 11.89 | 0.15 | 80 | student's attempts |
| `certificates.course_id` | unique `(student_id, course_id)`, `(issued_at)` | 1.45 | 0.05 | 32 | certificates of a course |

Absolute gains are single-digit milliseconds per lookup at 150 000 rows, but they grow linearly with table size, and several of these tables are read inside per-tutor / per-course loops. They are not what made the three reported endpoints slow (that was round-trip count, fixed in the API); they are preventive, which is why the migration stays a proposal that needs approval.

## Classification detail for the non-obvious cases

* **`notifications.user_id` — NOT recommended.** A legacy column; the live inbox column `recipient_user_id` already has `(recipient_user_id, created_at DESC)`, `(recipient_user_id, category)`, `(recipient_user_id, read_at)`. The inbox page plan (30 rows) is an index scan touching 16 buffers, 0.12 ms (`query-plans-new-queries.json`). **The notification slowness needed no index.**
* **LOW_PRIORITY (20)**, e.g. `student_learning_events.course_id` (55× but one call site), `student_course_progress.course_version_id` (119×, 11 ms saved, one call site), `student_class_assignments.student_enrolment_id`, `examinations.course_id`, `student_enrolments.pathway_id`. Revisit if production row counts exceed the synthetic ones or a feature starts to filter on them.
* **NEEDS_INVESTIGATION (10)**: `examination_results.student_id`, `tutor_reviews.student_id`, `user_roles.role_id`, `student_lesson_progress.lesson_id` — filtered in code but the generic generator could not create ≥ 1 000 valid rows (unique-constraint collisions); `student_study_activities.academic_context_id`, `tutor_consultation_proposals.consultation_request_id` — column NULL in synthetic data (check constraints); `academic_group_memberships.group_id` — only a partial index leads with it, confirm the query predicate matches; `guardian_consents.guardian_user_id`, `parent_dashboard_access_logs.student_id` — used, benefit unclear at 15 000 rows; `notifications.user_id` — see above. These need production row counts or hand-built data and are **not** proposed.
* **Redundant existing index (not touched):** `student_module_progress (student_id, module_id)` duplicates the unique constraint `uq_student_module_progress` on the same columns. Dropping it would save write cost, but this sprint did not drop anything; flagged for a later, approved cleanup.
* **Redundancy check on the proposal:** none of the 11 new indexes has the same leading columns as any other non-partial index (`migration-validation-*.json → "redundant with another index": 0`).

## Limitations

* Synthetic data; FK values spread over 500 ids — not production's skew.
* A generic generator filled the tables; where unique/check constraints rejected rows, those tables are in NEEDS_INVESTIGATION, not guessed.
* Production index-usage statistics, row counts and write rates were not available; the audit's "benefit" is read-side, with write overhead measured only on bulk insert.
* Plan cache and warm buffers: all timings are hot-cache; cold-cache differences would favour indexes further.
