# EDU-PERF-004 — Tutor Database Audit (Phase 1, baseline)

Reuses the EDU-PERF-002 foreign-key audit (`docs/EDU-PERF-002-FOREIGN-KEY-INDEX-AUDIT.md`, `docs/evidence/EDU-PERF-002/fk-audit-full.md`, `fk-classification.json`, `query-plans-new-queries.json`). **Nothing here was run against production.** All measurements are on a throwaway local PostgreSQL (embedded, port 54329).

## 1. Where the time goes

| Observation | Evidence |
|---|---|
| Statement **execution** time is small (sub-millisecond to a few ms on the seeded dataset). | PERF-002 `EXPLAIN` plans; PG log `duration:` values in `sql-tutor-baseline-local.json` |
| Statement **count** is large on tutor read paths (up to 50 per request; 280–380 per page). | `endpoints-tutor-baseline-local.json`, `routes-baseline-local.json` |
| In production each statement costs about 0.75 s (public-endpoint calibration; REGION-AUDIT). | modeled, see REGION-AUDIT |

⇒ The database engine is not the bottleneck; **round trips** are. The highest-value database-layer change is fewer, wider queries, not more indexes.

## 2. Query-shape problems (tutor paths)

Statement counts are measured. "Shape" for the write paths and analytics is read from the service code and **will be confirmed against the statement log at the start of Phase 2** before anything is rewritten.

| Path | Shape | Statements | Fix class |
|---|---|---:|---|
| `listTutorAssignments` | per-distinct-course sequence of 4 dependent selects | 34 (≈ 7 courses × 4 + 6) | replace with the existing single-query `tutorCourseIds` set + one `assignment` query |
| `/tutors/me/profile` | interactive transaction, 6 child reads | 10 | one `findUnique` with `select`+nested relations, or `Promise.all` without a transaction (read-only) |
| `POST /tutors/me/expertise` | validate pathway/subject/level/duplicate/course, insert, audit, read-back | 12 | merge validations; keep uniqueness guard |
| `POST /tutors/me/courses` | subject/expertise check, course, version, modules, lessons, audit (each module/lesson its own insert) | 18 | `createMany` for modules/lessons within the transaction (keep ownership + DRAFT status) |
| `POST /assignments` | assignment insert, `deleteMany` targets, **N separate `create`** in `Promise.all` | 10 | `createMany` for targets; skip `deleteMany` on a fresh assignment |
| `/assignments/:id/submissions` (×30) | 7 each | 210 | one tutor-wide submissions query |
| `/courses/:id/content` | modules → lessons → resources per level | 28–33 | batch by `IN (...)` / one include |
| analytics students | per-student/per-course loops | 21–50 | aggregate queries |

## 3. Foreign-key index coverage (from PERF-002; unchanged)

539 foreign keys, 362 without a covering index. PERF-002 classified them and **recommended 11**, validated on an isolated PostgreSQL, **not applied** anywhere:

| Table.column | Tutor path it affects |
|---|---|
| `group_subjects.course_id`, `group_subjects.group_id`, `group_subjects.instructor_id` | the 4-query access check |
| `group_instructors.group_id` | same |
| `student_course_enrolments.course_id` | students/eligible students/course learners |
| `tutor_subject_expertise.course_id` | expertise, course ownership |
| `live_classes.course_id` | classes |
| `student_course_progress.course_id`, `student_module_progress.module_id` | progress/analytics |
| `examination_attempts.student_id`, `certificates.course_id` | student detail |

Files: `docs/evidence/EDU-PERF-002/0036_perf002_foreign_key_indexes.PROPOSED.sql`, `…ROLLBACK.sql` (not in `infra/database/migrations`).

Other FK classes the sprint brief names (assignments.*, assignment targets, submissions, notifications, course_modules/lessons, tutor_*) were classified NOT_RECOMMENDED or LOW_PRIORITY in PERF-002 (low cardinality, or covered by an existing composite/unique index, or write-hot). I will **not create the other ~350 indexes** (write overhead, no read benefit shown).

## 4. What I can and cannot establish

| Item | Status |
|---|---|
| Existing/composite coverage, plan shapes, redundancy of the 11 | PASS (PERF-002, reused) |
| Production table sizes, index usage statistics (`pg_stat_user_indexes`), real write rates | **BLOCKED**: needs production read access; not requested and not taken |
| Benefit of the 11 indexes on the seeded local data | small: tables are small enough for sequential scans; benefit grows with row count (PERF-002 scale test) |
| Production migration | **needs separate explicit approval**; this sprint will at most re-validate the proposal on an isolated DB |

## 5. Phase 2 database plan

1. Code-level statement reduction (Section 2) — no schema change, no migration.
2. Re-validate the PERF-002 index proposal on a fresh isolated DB with the current schema (apply, `EXPLAIN` the rewritten queries, rollback); update evidence under `docs/evidence/EDU-PERF-004/`.
3. If new tutor-path queries want an index not in the 11, document it as a proposal only.
4. `schema.prisma` and `infra/database/migrations` are not edited.
