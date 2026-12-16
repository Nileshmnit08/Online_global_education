# EDU-PERF-002 — Index migration proposal

**Status: PROPOSAL ONLY. Not applied to any shared or production database. Not placed in `infra/database/migrations/`.** Applying it needs separate, explicit approval.

Files (in `docs/evidence/EDU-PERF-002/`):

* `0036_perf002_foreign_key_indexes.PROPOSED.sql` — the migration
* `0036_perf002_foreign_key_indexes.ROLLBACK.sql` — the rollback
* `migration-validation-fresh.json`, `migration-validation-scale.json` — validation output

## Exact SQL

```sql
SET statement_timeout = 0;
SET lock_timeout = '5s';

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_course            ON group_subjects (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_group             ON group_subjects (group_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_instructor        ON group_subjects (instructor_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_instructors_group          ON group_instructors (group_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_enrolments_course ON student_course_enrolments (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tutor_subject_expertise_course   ON tutor_subject_expertise (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_live_classes_course              ON live_classes (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_progress_course   ON student_course_progress (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_module_progress_module   ON student_module_progress (module_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_examination_attempts_student     ON examination_attempts (student_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_certificates_course              ON certificates (course_id);
```

## Rollback

```sql
SET statement_timeout = 0;
SET lock_timeout = '5s';
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_group;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_instructor;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_instructors_group;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_course_enrolments_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_tutor_subject_expertise_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_live_classes_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_course_progress_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_module_progress_module;
DROP INDEX CONCURRENTLY IF EXISTS idx_examination_attempts_student;
DROP INDEX CONCURRENTLY IF EXISTS idx_certificates_course;
```

Rollback loses no data; the indexes are derived structures.

## Why `CONCURRENTLY`, and what it requires

* `CREATE INDEX CONCURRENTLY` takes only a `SHARE UPDATE EXCLUSIVE` lock: reads and writes continue during the build. A plain `CREATE INDEX` would block writes to the table (including enrolments and progress saves) for the duration.
* It **cannot run inside a transaction block.** The repo applies migrations with `psql -f`, which is autocommit by default — do **not** use `--single-transaction` / `-1`, and do not paste it into a client that wraps statements in a transaction.
* The deployment connects through the Supabase **transaction pooler** (port 6543). Run this file over the **direct or session connection (port 5432)**, with the session `statement_timeout` off (set in the file) so a build is not cancelled.
* If a concurrent build is interrupted it leaves an `INVALID` index; the file is idempotent (`IF NOT EXISTS` skips an invalid-but-present name, so drop the invalid index first with `DROP INDEX CONCURRENTLY`, then re-run). Detect with: `SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid;`
* `lock_timeout = '5s'` stops the statement from queueing behind a long transaction and, in turn, blocking everything behind it.
* The production PostgreSQL version was **not** checked here (the throwaway database is 17.12); `CONCURRENTLY` has been available for far longer than any supported version, so no version blocker is expected, but confirm before applying.

## Validation performed (isolated local PostgreSQL, synthetic data)

| Check | Fresh DB (0001–0035, empty) | Scale DB (150 000-row tables) |
|---|---|---|
| Apply (autocommit) | OK, 155 ms | OK, 1 947 ms |
| Re-apply (idempotent) | OK, 11 ms, no change | OK, 4 ms |
| Invalid indexes after build | 0 | 0 |
| Name collisions with existing indexes | 0 | 0 |
| Redundant with another index (same leading columns) | 0 | 0 |
| Rollback | OK, 101 ms, 0 indexes left | OK, 82 ms, 0 left |
| Re-apply after rollback | OK | OK |

Build time scales with table size; 150 000 rows × 11 indexes took about 2 s here (1.9–2.4 s over two runs). Production sizes are unknown to this sprint — **check row counts of the eleven tables first** (especially `student_course_progress`, `student_module_progress`, `examination_attempts`, `student_course_enrolments`), and run the build in a low-traffic window.

## Query-plan evidence (scale DB, lookup of the most frequent FK value)

All eleven change from `Seq Scan` to `Bitmap Heap Scan > Bitmap Index Scan(new index)`:

| FK | Before ms | After ms | × |
|---|---:|---:|---:|
| `group_subjects.course_id` | 9.34 | 0.37 | 25 |
| `group_subjects.group_id` | 9.14 | 0.22 | 43 |
| `group_subjects.instructor_id` | 10.29 | 0.21 | 48 |
| `group_instructors.group_id` | 9.31 | 0.22 | 42 |
| `student_course_enrolments.course_id` | 11.30 | 0.23 | 49 |
| `tutor_subject_expertise.course_id` | 11.52 | 0.24 | 48 |
| `live_classes.course_id` | 11.08 | 0.31 | 35 |
| `student_course_progress.course_id` | 10.58 | 0.24 | 44 |
| `student_module_progress.module_id` | 10.19 | 0.24 | 42 |
| `examination_attempts.student_id` | 11.89 | 0.15 | 80 |
| `certificates.course_id` | 1.45 | 0.05 | 32 |

Full plan nodes and buffer counts: `migration-validation-scale.json`.

## Costs

* **Write overhead:** each extra index slowed a 100 000-row bulk insert by 18 %–77 % in the experiment (`fk-experiments.json → writeOverhead`). The 11 chosen tables are read-mostly (enrolments, progress, assignments of groups), but `student_course_progress`, `student_module_progress` and `examination_attempts` take frequent writes; the measured trade-off was judged acceptable only because each lookup gets 25–80× faster.
* **Storage:** ≈ 1 MB per index at 150 000 rows (0.13 MB for certificates at 15 000) (`migration-validation-scale.json → created[].bytes`).

## Prisma schema

`schema.prisma` needs matching `@@index` entries so `prisma migrate diff`/`db pull` do not report drift, e.g. `@@index([courseId], map: "idx_group_subjects_course")` on `GroupSubject`, and the same pattern for the other ten. **Not edited this sprint** (the schema is the source for the generated client; changing it without applying the migration would only create drift in the other direction).

## What is deliberately not in the migration

* The 20 LOW_PRIORITY and 10 NEEDS_INVESTIGATION keys (see the FK audit).
* `notifications.user_id` (legacy column; the real inbox columns are already indexed).
* Dropping the redundant `student_module_progress (student_id, module_id)` index.

## Required before approval

1. Production row counts and index-usage statistics for the 11 tables.
2. Confirmation of PostgreSQL version and a direct (5432) connection for the run.
3. A maintenance window or at least a low-traffic time.
4. Explicit sign-off: **no production migration was applied in this sprint.**
