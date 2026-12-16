# EDU-PERF-005 — Stage 2 report: tutor analytics aggregated in PostgreSQL

Status: **implemented and verified locally. Not committed, not pushed, not deployed. Not verified on production.**
Every number below comes from a throwaway local PostgreSQL with synthetic data (the datasets of the stage 1 audit, `docs/EDU-PERF-005-ANALYTICS-AUDIT.md`). Where a production figure appears it is labelled *modeled*.

## 1. What was done

`GET /analytics/tutors/me/students` used to load every progress, lesson, event, submission and exam row of every student of the tutor into the API (466,469 rows, 77 MB at 1,000 students), reduce them in JavaScript to a few numbers per student, and then throw the rows away. It now asks PostgreSQL for those totals: **one row per student, in one statement**. The same aggregate also serves `GET /analytics/tutors/me/courses/:courseId`, which had the same shape (stage 1 plan item 2).

| | Before | After |
|---|---|---|
| Statements per call (1,000 students) | 19–20 | **2** (the tutor's course list, then one aggregate) |
| Rows read into the API | 466,469 | **1,040** |
| Largest bind count in one statement | 23,188 (fails at 32,768) | **11, whatever the data size** |
| Heap growth per call | +247 to +331 MB | **+1 MB** |
| Response | 536,490 B | 536,490 B (unchanged contract) |

## 2. Order of work (as required)

1. **Baseline first.** Before changing any code, the unmodified build (`dist`) was copied and its output for `GET /analytics/tutors/me/students` was captured on four datasets and stored in `docs/evidence/EDU-PERF-005/baseline/students-output-{small,medium,large,xlarge}.json` (the xlarge baseline came from the same old per-student code in chunks of 150 students, because the old single call fails there). The same was done for the course endpoint (`course-output-*.json`).
2. **Real-backend regression spec** pinned the behaviour (section 5), mutation-checked.
3. **Rewrite** (section 3), then re-run the saved baselines against the new build, field by field.

Datasets (local, throwaway; copied from one database so the tiers are comparable): small 30 students / 300 enrolments, medium 330 / 3,300, large 1,000 / 10,000, xlarge 3,330 / 33,300 (76,803 submissions).

## 3. The change

- `learning-analytics.repository.ts` — new `getStudentOverviewAggregates(courseIds)`: one SQL statement of CTEs. The tutor's course list is **one** array parameter, so the statement has the same number of binds for any number of courses, students or records. Students are those enrolled (ACTIVE, IN_PROGRESS or COMPLETED) on the tutor's courses; every record is restricted to those courses.
- `learning-analytics.service.ts` — `getStudentOverview` is split into totals (`overviewInputsFromSource`) and the formula (`overviewFromInputs`, the previous code unchanged). The tutor summary and the course analytics now use the aggregate rows with the same formula. `getTutorStudentsSummary` resolves the tutor's courses once (it did so twice) and returns `[]` for a tutor with none.
- `student-overview-inputs.ts` (new) — the reduction of source rows to those totals, shared by the single-student path and the in-memory test repository.
- Interfaces and the in-memory repository — the new method.
- `getStudentSourceDataMany` is kept: it is no longer called by production code and serves only as the reference the tests compare against. Removing it is a possible clean-up.

How each rule of the old code is expressed (all verified against the old output):

| Rule | In SQL |
|---|---|
| Course progress count, required and completed lessons | `student_course_progress` on the tutor's courses |
| Learning minutes | sum of `watched_seconds` of lessons of the tutor's courses, then `Math.round(seconds/60)` as before |
| Active days | distinct **UTC** dates (`at time zone 'UTC'`) of the **newest 500** events per student on those courses |
| Assignments | per (student, assignment), excluding CANCELLED: handed in if any attempt has `submitted_at`; marked by the newest attempt that has a PUBLISHED evaluation |
| Work set for the student, never opened, past due | counts as not handed in; targets STUDENT, COURSE_ENROLMENT, ACADEMIC_GROUP, CLASS exactly as before |
| Exams | published results whose examination belongs to those courses |

## 4. Before and after (local, throwaway database, synthetic data)

### 4.1 Service level, `GET /analytics/tutors/me/students` (connection limit 1, p50 of 5–7 runs)

| Tier | Before | After |
|---|---|---|
| small (30) | 259 ms, 18 statements, 13,798 rows, +22 MB heap | 75–108 ms, 2 statements, 70 rows, +0 MB |
| medium (330) | 1,901 ms (max 5,701), 19 statements, 167,334 rows, +127 MB | 248–337 ms, 2, 370 rows, +1 MB |
| large (1,000) | **6,126 ms (max 16,699)**, 20, 466,469 rows, +331 MB (peak +277 MB) | **585–706 ms**, 2, 1,040 rows, +1 MB |
| xlarge (3,330) | **FAILS** (`too many bind variables … expected maximum of 32767, received 32768`) | **1.9–2.7 s**, 2, 3,370 rows, +5 MB, 1.8 MB response |

The large-tier "after" figure varied from 585 to 706 ms across runs (other processes were running). SQL execution time summed from Prisma query events: before ≈ 1.35 s of the 6.1 s (the rest is decoding and stitching rows in the API); after ≈ 0.56 to 0.66 s of 0.59 to 0.71 s. `EXPLAIN (ANALYZE)` of the aggregate on the large tier: 689 ms execution, sequential scans of the source tables (the largest, `student_lesson_progress` with 208k rows, takes 52 ms), events through `idx_student_learning_events_student_time` (1,000 loops); a trial that computed the active days in a per-student lateral subquery was not faster (about 0.69 s) and was reverted (`baseline/explain-aggregate-large.json`).

### 4.2 Course analytics, `GET /analytics/tutors/me/courses/:id` (biggest course of the tutor)

| Tier (learners) | Before | After |
|---|---|---|
| small (10) | 31 ms, 17 statements | 11–17 ms, 2 |
| medium (90) | 83–92 ms, 17 | 67–71 ms, 2 (SQL time is higher, 65 vs 37 ms; fewer round trips) |
| large (262) | 274 ms, 17, 14,548 rows, +17 MB | 105 ms, 2, 302 rows, +0 MB |
| xlarge (842) | 648 ms, 17, 47,011 rows, +54 MB | 217 ms, 2, 882 rows, +1 MB |

At small and medium sizes the gain is small: the aggregate does more work in the database than the old per-course queries. The gain is the round trips and the memory, and it grows with data.

### 4.3 Through the real HTTP API (built `dist`, real PostgreSQL, tutor token), large tier, warm p50

| Setup | Before | After |
|---|---|---|
| Local database, Prisma pool of 1 (as a serverless instance) | **HTTP 503 after 10 to 15 s** (pool wait timed out) | **633 ms**, 200 |
| Local database, default pool | 4,427 ms | 899 ms |
| Database behind a 60 ms-per-chunk delay proxy (simulated distance) | 8,651 ms (cold 11,247) | 1,238 ms (cold 1,853) |
| Course analytics, same three setups | 363 / 215 / 2,984 ms | 120 / 140 / 640 ms |
| Response size | 536,577 B | 536,577 B |

The delay proxy is a local simulation, not a production measurement. Files: `baseline/http-{before,after}-*.json`.

### 4.4 Tutor pages in a browser (large tier; local web and API)

| Page | Before | After |
|---|---|---|
| `/tutor/progress` (analytics only) | 5.8 s | **1.6 s** |
| `/tutor/dashboard` | 8.0 s | 5.8 s |
| `/tutor/students` | 11.9 s | 8.8 s |
| `/tutor/assignments`, `/tutor/courses`, course detail, student detail (not fed by these analytics; differences are run-to-run noise) | 5.0 s, 0.6 s, 0.5 s, 0.6 s | 3.8 s, 0.7 s, 0.6 s, 0.5 s |

The dashboard and students pages are still dominated by two payloads this sprint does not touch: `/tutors/me/assignments/submissions` (15.9 MB) and `/tutors/me/students` (2.6 MB), which block the browser's main thread for 6 to 7 s on the students page. Run-to-run variation is about ±10 %. Files: `pages-large-local.json` (before), `pages-large-after-local.json`.

### 4.5 Modeled production impact (not measured)

With the model from earlier sprints (0.40 s plus about 0.75 s per sequential statement from the API's region to the database), 19 to 20 statements ≈ 14.7 to 15.4 s, which is at the 15 s client timeout; 2 statements ≈ 1.9 s plus the aggregate's own execution (0.6 to 0.7 s locally; production execution time is unknown). The model is an estimate, not a measurement.

## 5. Tests

| Check | Result |
|---|---|
| New spec `tests/tutor-students-summary.db.spec.ts` (real PostgreSQL, 14 tests) | **14 passed** |
| Spec mutation check: 8 deliberate SQL bugs (CANCELLED counted, exam scope removed, watch-time scope removed, events window removed, unpublished exams counted, draft evaluations counted, UTC date replaced by session date, submission scope removed) | **8 of 8 caught** (3 to 6 tests fail each) |
| Whole API Jest suite, `--runInBand`, fresh real database | **108 suites, 632 tests passed** (stage 1 baseline 107 / 618; +1 suite, +14 tests) |
| Existing learning-analytics unit and integration specs | passed |
| Old output vs new, small / medium / large, all 14 fields of every student | **0 differences** (30 / 330 / 1,000 students) |
| Old output vs new, xlarge (3,330 students) | 5 field differences in **3 students**, each ±0.01, all verified to be averages that fall exactly on a half-cent where the old float addition order mattered (section 6) |
| Old vs new course analytics, 4 tiers (10 / 90 / 262 / 842 learners) | **0 differences** |
| HTTP security matrix on the new API (16 checks) | **16 PASS** |
| Same matrix on the old API | 13 PASS, 3 FAIL, all because the old API answered 503 for tutor A at this size |
| Web app | not changed; web tests not re-run |

The spec covers: the exact student set; every student equal to the per-student reference path; a hand-computed student exercising each rule (60 % mark from the newest attempt with a published mark, a not-handed-in assignment, a draft mark ignored, CANCELLED/DRAFT/not-yet-due/other-tutors' work ignored, exams 80 and 90 with unpublished, other-course and course-less results ignored, 23:30Z and 00:30Z counted as two days, 900 s on the other tutor's lesson not counted); the newest-500 window; work set through a student, a class (created with foreign-key checks switched off inside one transaction on the throwaway database), a group and a COMPLETED course; two-mark half-cent averages; tutor B seeing only B's records for a student who is also on A's courses; a user with no tutor profile, a tutor with no enrolments and an admin without courses getting `[]`; a tutor refused another tutor's course (403); an admin getting only that course's data; exactly two statements; and 33,000 submissions by one student succeeding while the reference path still fails with the bind-variable error.

HTTP security matrix (`baseline/http-after-local.json`): anonymous 401 and student 403 and parent 403 on both analytics routes; a tutor with no courses and an admin without courses of their own get 200 and `[]`; tutor A's list equals exactly the students in A's `course-learners`; every entry has the same 14 fields; tutor B gets 200 and none of A's students; tutor B gets 403 for A's course analytics and A's student detail; tutor A gets 200 for their course, 403 for a random course id, 400 for a malformed id.

## 6. Differences from the old behaviour (all deliberate or unavoidable)

1. **Order of the list.** The old list followed the database's scan order (undefined). The new one is ordered by student id. The web does not depend on order, but the course page lists learners in API order, so the order users see may differ.
2. **Averages on an exact half-cent.** The old code added decimal marks as floats in the order the database returned them, so an average such as 51.705 could land on 51.70 or 51.71 depending on row order. The new code adds in a fixed order (assignments by assignment id, exams by creation time then id) and shows the same result as the old code in all but 5 fields of 3 students out of 3,330 (xlarge), by ±0.01 and ±0.01 to the overall score derived from it. A cents-based exact rounding was tried and rejected because it changed more students (61 of 3,330 on the tutor list, 20 of 262 on a course).
3. **More than one PUBLISHED evaluation on one submission.** The schema allows it. The old code used whichever the database returned first; the new code uses the most recently evaluated. Not exercised by the datasets.
4. **Dead status values.** The code names enrolment statuses `ENROLLED` and `IN_PROGRESS`, but the database check constraint allows only PENDING, ACTIVE, COMPLETED and DROPPED, so they never occur. The SQL keeps the same lists so the behaviour is identical if the constraint ever changes.
5. `dataFreshnessAt` is still the time of the request (excluded from all comparisons).

## 7. Not changed, and remaining limitations

- **No index, migration, configuration, region, cache, commit, push or deploy.** Private tutor analytics are not cached.
- **Not production-verified.** Production timings, plans and the effect of the real region/pool settings are NOT TESTED.
- The aggregate still scans `student_lesson_progress` and the events of the tutor's students. At 3,330 students it takes about 2 s locally. If production data approaches that, the index candidates from the audit (`examination_results(student_id)`, `student_course_enrolments(course_id, status)`, `student_class_assignments(student_enrolment_id)`) remain proposals for a separate, approved migration.
- `GET /analytics/tutors/me/students/:studentId` (single student: 17 statements), the parent endpoints and the admin institution overview still use the per-student path. They were not in the approved scope.
- **Separate optimisation items, unchanged and still open:** the 16 MB unpaginated `/tutors/me/assignments/submissions` response and the 2.7 MB `/tutors/me/students` response; the 40 per-course `/courses/:id` requests on `/tutor/assignments` (`apps/web/src/hooks/evaluation.ts:14`); the web-side main-thread blocking on `/tutor/students`; the payload still carries the 14 overview fields of which the web uses 6.
- Test data is synthetic and uniform; real distributions (long-tail event counts, many ties) may behave differently.

## 8. Files

Changed (tracked):
- `services/api/src/modules/learning-analytics/learning-analytics.repository.ts`
- `services/api/src/modules/learning-analytics/learning-analytics.service.ts`
- `services/api/src/modules/learning-analytics/interfaces/learning-analytics.interfaces.ts`
- `services/api/src/modules/learning-analytics/tests/in-memory-learning-analytics.repository.ts`

New (untracked):
- `services/api/src/modules/learning-analytics/student-overview-inputs.ts`
- `services/api/src/modules/learning-analytics/tests/tutor-students-summary.db.spec.ts`
- `docs/EDU-PERF-005-STAGE2-REPORT.md` (this file); `docs/EDU-PERF-005-ANALYTICS-AUDIT.md` (stage 1)
- `docs/evidence/EDU-PERF-005/` (stage 1 profiles, plus `baseline/`: outputs, measurements, equivalence results, HTTP and security results, EXPLAIN, full Jest log, `dataset-xlarge.json`, `pages-large-after-local.json`)

`SMTP-CONFIG-TEMPLATE.txt` is not part of this work and was not touched.

## 9. How to repeat

Throwaway PostgreSQL built from `infra/database/migrations`; `TEST_DATABASE_URL=postgresql://…@127.0.0.1:…/<fresh db>` then `npx jest --runInBand` in `services/api` (the new spec skips itself without it and refuses a non-local host). The measurement scripts live in the session scratchpad, not in the repository.
