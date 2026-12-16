# EDU-PERF-006 — Implementation Report

Status: **implemented and verified locally; NOT committed, NOT pushed, NOT deployed.** Baseline `c223814`, branch `main`.
No migration, no index, no production database or environment change, no Vercel region change.

## 1. Root causes

1. The dashboard reduced three unpaginated payloads in the browser (all submissions, all enrolment records, all student
   overviews) to obtain six small figures. At large scale the submissions call alone was 15.9 MB; at xlarge 52.7 MB.
2. `/tutor/students` loaded every student, then filtered / searched / sorted and **rendered** all of them (48,399 DOM nodes at
   1,000 students), with 3–10 s of main-thread blocking.
3. Server side: 6–12 sequential statements for submissions, 8 for student records, and the PERF-005 overview aggregate
   (≈2.4 s DB time at xlarge) used only for two numbers per student.
4. Minor: quadratic grouping of submissions, search not debounced, the course-learner list fetched only to count learners.

## 2. What changed

### API (`services/api/src/modules/tutor-workspace/`)
| File | Change |
|---|---|
| `tutor-overview.queries.ts` (new) | `dashboardSummary`, `rosterPage`: one CTE statement each, returning one `jsonb` document; every value a bind parameter |
| `dto/tutor-roster.dto.ts` (new) | `TutorRosterQueryDto`: `page` 1–100000, `pageSize` 1–100 (default 25), `q` ≤100, `courseId` UUID, `band`, `attention`, `sort` ∈ id/progress/attention; unknown parameters rejected (global `forbidNonWhitelisted`) |
| `tutor-workspace.service.ts` | `dashboardSummary(tutorUserId)`, `roster(tutorUserId, query)` — 2 statements each (the shared `tutorCourseIds`, then the CTE) |
| `tutor-workspace.module.ts` | `GET tutors/me/dashboard/summary`, `GET tutors/me/students/roster`, both `Cache-Control: private, no-store`, same `@Roles('TUTOR','TEACHER')` |
| `tests/tutor-overview.db.spec.ts` (new) | real-PostgreSQL spec (see security doc §3) |

**Old endpoints are untouched** (`/tutors/me/assignments/submissions`, `/tutors/me/students`, `/analytics/tutors/me/*`) and
still serve the student-detail, evaluation, reviews and assignments pages. The change is backward-compatible.

### Dashboard summary — response shape (≈4 KB)
`students.total`; `assignments.total`; `submissions {total, pendingEvaluation, byStatus}`; `pendingEvaluations` (the 5 oldest);
`recentActivity` (8, submitted / evaluated); `recentEnrolments` (5, with student name and course title).

### Roster page — response shape (≈58 KB for 25 rows)
`items[{studentId, name, completion, lessonsCompleted, band, attention[], courses[…]}]`, `page`, `pageSize`, `total`,
`totals{students, needingAttention, pendingEvaluations}`, `courses[{courseId, title}]` (for the course filter).
Search, band, attention, course filter, sort and paging are all done in SQL. The roster does **not** use the heavy
PERF-005 aggregate; it computes `round(sum(completed)/sum(required)*100, 2)` and `sum(completed)` from
`student_course_progress` only, scoped to the tutor's courses.

### Web (`apps/web/src/`)
| File | Change |
|---|---|
| `components/tutor/dashboard.tsx` | pending, activity, students preview, recent enrolments and the stat cards read `useTutorDashboardSummary`; courses via `useTutorCourses({ withLearners: false })` |
| `components/tutor/students/roster.tsx` | server-paged (`useRosterPage`), debounced search, filter change resets to page 1, Previous/Next pager, stat cards from `totals`, previous page stays visible and dims while the next loads |
| `hooks/students.ts` | `useRoster` removed → `useRosterPage` |
| `hooks/tutor.ts` | `useTutorDashboardSummary`; linear grouping; `withLearners:false` falls back to the course list's `enrolledCount` |
| `hooks/evaluation.ts` | assignment writes also invalidate the summary and roster queries |
| `components/query.tsx` | `useApi` options `keepPrevious`, `gcTime` |
| `lib/students.ts`, `lib/tutor.ts` | `rosterPath`, `ROSTER_PAGE_SIZE`, response types |
| `tests/students.test.ts`, `e2e/*` | unit tests, mocked E2E, and a real-backend spec (`tutor-payload-real.spec.ts`, skipped unless `E2E_REAL_API=1` and `E2E_PERF_SEED`) |

Query keys remain `[user?.id, path]` (the full query string is part of the key) and TanStack Query de-duplicates identical
in-flight requests; the private data is never cached by the browser or any shared cache (`no-store`).

## 3. Tests

| Suite | Result |
|---|---|
| API Jest, `--runInBand`, fresh migrated DB (`api-jest-output.txt`) | **109 suites, 652 tests, all pass** (before: 108 / 632) |
| `src/modules/tutor-workspace` | 27/27, mutation-checked |
| Vitest (web) | **417 passed, 2 skipped** (before: 414 / 2) |
| `tsc --noEmit` web and API | clean |
| Mocked Playwright `tutor-students` + `tutor-course-builder` | 31 passed (3 real-backend tests skipped by design); `tutor-students` 27 × 3 repeats = 81/81 earlier |
| Real-backend Playwright `tutor-payload-real.spec.ts` (xlarge DB) | 3/3 pass |
| HTTP security matrix | 37/37 pass |
| Equivalence oracle (new vs old payloads) | 0 failures at all four tiers |

**Known failures that existed before this sprint and are unrelated** (`mocked.spec.ts -g "tutor portal"`: 34 pass / 3 fail):
"courses: search, subject, status and sort", "profile shows real fields…", "sidebar: Earnings is disabled…"; the earlier-noted
`tutor-evaluation:563`, `tutor-reviews:289` and `tutor-account:451/457/463` were also present before and I did not touch them.
I fixed one stale assertion in a test I had already edited ('No courses are linked to you yet' → 'Start sharing your expertise with students.').
I did not re-run the whole mocked Playwright suite in this final pass; the seeded real specs
(`tutor-seeded`, `tutor-students-seeded`, `tutor-workspace-seeded`) were **NOT RUN** (they need `E2E_SEED_IDS` and rewrite tracked screenshots).

## 4. Before / after in one table (large = 1,000 students, local)

| | Before | After |
|---|---|---|
| Dashboard API calls / KB / largest | 12 / 19,557 / 15,880 KB | 8 / 43 / 19 KB |
| Dashboard usable | 9.2 s | 0.39 s |
| Students API calls / KB | 9 / 19,539 | 4 / 60 |
| Students rows / DOM nodes / blocking | 1,000 / 48,399 / 6.8 s | 25 / 1,604 / 0 ms |
| Students usable | 9.6 s | 0.39 s |
| DB statements per page's data | 6 + 8 + 2 (+ extras) | 2 + 2 |
| xlarge usable (dashboard / students) | 13.2 s / 13.4 s | 0.74 s / 0.58 s |

Full tables and caveats: `EDU-PERF-006-PERFORMANCE-COMPARISON.md`.

## 5. Decisions worth knowing

* **Raw SQL**, parameterised only, because one statement replaces 6+ sequential ones and the aggregation stays in PostgreSQL;
  covered by a real-DB spec and an oracle. No ORM-level equivalent exists without 6+ statements.
* **`tutorCourseIds` kept as a separate statement** so that there is a single source of truth for who may see which course.
  Folding it into the SQL would save one modeled round trip (~0.75 s) but duplicates an access rule; left as a candidate.
* **Name ordering** uses `collate "C"` (deterministic across databases), unlike the old browser `localeCompare`.
* **Ties** among pending submissions are broken by `submitted_at asc nulls first, id`.
* **Pending count** still includes submissions from students no longer enrolled, as before.
* **`ENROLLED`** is not a reachable status (database check constraint); the learner set is ACTIVE / IN_PROGRESS / COMPLETED.
* `lib/students.ts` `rosterRows` / `filterRoster` and `hooks/tutor.ts` `useTutorStudentRecords` / `useTutorLearners` are now unused
  by these two pages but kept: their tests pin the semantics and other pages may adopt them.
* **No virtualisation**: measured as not needed at 25 rows per page.

## 6. Remaining bottlenecks and candidates (not done; need separate approval where noted)

1. **Production latency (modeled):** 2 sequential cross-region statements ≈ 1.9 s per new endpoint; the sprint's p95 < 500 ms
   cannot be met in production on today's topology. Options: single-statement variant (above), region alignment (**approval needed**).
2. Student-detail page still downloads the full submissions payload (`useStudentWork`).
3. Tutor assignments page: ~40 `/courses/:id` calls. `/tutor/courses` still uses `course-learners`.
4. `/analytics/tutors/me/students` still costs ≈2.4 s DB at xlarge for the pages that use it.
5. Indexes (**separate approval + migration**): none proposed here; the new statements measured 80–280 ms DB time at large/xlarge without any.
6. The classes widgets refetch on every dashboard visit (`refetchOnMount: 'always'`) — existing behaviour.
7. INP and exact action-feedback timing: NOT TESTED.

## 7. Confirmations

* No migration created or applied; no index created; no `prisma/schema` change.
* No commit, no push, no deployment; nothing staged. `SMTP-CONFIG-TEMPLATE.txt` untouched and untracked.
* Production database, production credentials, production environment variables and Vercel regions untouched; only the
  throw-away local PostgreSQL on port 54329 was used.
