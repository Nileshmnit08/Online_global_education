# EDU-PERF-001 — Final report

Detail: BASELINE, FRONTEND-AUDIT, API-AUDIT, DATABASE-AUDIT, ROOT-CAUSES, OPTIMIZATION-RESULTS, REGRESSION-RESULTS (all `docs/EDU-PERF-001-*.md`); evidence in `docs/evidence/EDU-PERF-001/`.

## 1. Overall baseline
Local production builds, throwaway PostgreSQL, synthetic data (1 admin, 3 tutors, one with 40 courses, 30 students, 300 enrolments). Rendering was healthy (LCP/FCP < 2.5 s everywhere). The problem was **request and query volume**: tutor pages made 47–54 API requests and one crawl pass ran 151,567 SQL statements; a second tutor page view within a minute got HTTP 429 on 20 of 41 requests. On a simulated slow database (80 ms RTT, assumed, one connection) several endpoints returned 503 after 17–55 s.

## 2. Five slowest pages (baseline, local)
1. tutor `/tutor/courses/:id/curriculum`: 47 requests, 22.3 s summed API time, settled 1884 ms
2. tutor `/tutor/courses/:id`: 47, 22.6 s, 1834 ms
3. tutor `/tutor/dashboard`: 51, 24.3 s, 1781 ms
4. tutor `/tutor/students`: 47, 21.5 s, 1698 ms (LCP 1188 ms)
5. tutor `/tutor/courses`: 54, 20.0 s, 1685 ms

## 3. Ten slowest endpoints (baseline p95, local)
`analytics/tutors/me/courses/:id` 919 ms; `learning/courses` 343; `tutors/me/students` 270 (81 KB); `tutors/me/classes/summary` 258; `identity/login` 243 (hashing, expected); `analytics/tutors/me/students` 241; `students/me/classes` 234; `tutors/me/classes` 227; `students/me/learning-activity` 220; `students/me/classes/summary` 211. Table in API-AUDIT.

## 4. Slowest database queries
Individually fast (0.03–0.13 ms locally). The cost is count: ~11 per-student analytics queries run ~11,900 times each in one crawl. Missing indexes: 360 of 539 foreign keys lack a leading index (50 in hot tables); on a 600k-row scratch table an index took a filter from 73.5 ms to 1.06 ms. See DATABASE-AUDIT.

## 5. Root causes
R1–R13 in ROOT-CAUSES. Principal: per-course client fan-out (P0), per-student query fan-out (P0), sequential per-course queries (P1), four-round-trip auth guard (P1).

## 6. Files changed (all uncommitted)
API: `learning-analytics/` (interfaces, repository, service, controller, in-memory repo, service spec); `learning-content/` (interfaces, repository, in-memory repo); `learning-delivery/` (service, interfaces, `course-version-progress.spec.ts`); `identity/` (interfaces, repository, `jwt.strategy.ts`, in-memory repo, new `tests/auth-context.db.spec.ts`); `tutor-workspace/` (`tutor-workspace.service.ts`, `tests/tutor-workspace.db.spec.ts`).
Web: `hooks/tutor.ts`, `hooks/student.ts`, `lib/student.ts`, `lib/useDebounced.ts` (new), `components/analytics/data.tsx`, `components/classes/list.tsx`, `components/communications/inbox.tsx`, `components/ui.tsx`, `components/tutor/account/expertise.tsx` (loading-state height; file is from EDU-TUTOR-PROFILE-007, untracked).
Tests/mocks: `e2e/mocked.spec.ts`, `e2e/tutor-services.spec.ts`, `e2e/tutor-students.spec.ts`, `e2e/tutor-reviews.spec.ts`.
Docs: eight `docs/EDU-PERF-001-*.md` and `docs/evidence/EDU-PERF-001/`.
Other modified files in the working tree (`tutors/*`, `tutor/account/edit.tsx`, etc.) belong to EDU-TUTOR-PROFILE-007 and were left as they were.

## 7. Fixes implemented
Single `course-learners` endpoint and hook; batched analytics reads; batched `/learning/courses` with subject/level/hours; single-query auth context (no cache, same checks); one lesson query in `tutors/me/students`; student pages no longer fetch each course; 350 ms search debounce; taller loading states; backward-compatible fallback for older `/learning/courses` replies.

## 8. Before / after
Local: tutor pages 47–54 → 8–15 requests; summed API time 18–24 s → 0.2–0.8 s; settled 1.5–1.9 s → 0.77–0.88 s; LCP 1188–1328 → 200–312 ms on three pages; SQL statements 151,567 → 11,112 (−93%); all endpoint p95 < 250 ms. Simulated remote DB: light endpoint 516 → 216 ms; tutor analytics 503 at 16.7 s → 2.0 s; `learning/courses` 10.7 → 1.2 s; `tutors/me/students` 5.4 → 1.2 s. Detail: OPTIMIZATION-RESULTS.

## 9. API and frontend regression results
API: tsc, build clean; Jest 103 suites / 585 tests PASS (`--runInBand`, fresh DB). Web: tsc clean; Vitest 414 passed / 2 skipped; build OK; real-API verification 17/17. Mocked Playwright: first run 26 failures; the ones caused by this sprint (stale mocks, student analytics) are fixed (student/analytics group 98 passed, 1 failed); **the rest (navigation label "Student Main", `lang="en-US"`, PROFILE-007 expertise mocks, BUG-007 list-derived titles) remain failing and are not fixed**. See REGRESSION-RESULTS. Real-DB Playwright specs were not re-run.

## 10. Security test results
Anonymous 401; student 403 on new endpoint; another tutor gets an empty result and still 403 on the per-course endpoint; revoked/expired session and deleted user rejected (4 DB tests); logout then request 401; invalid token 401. No cache of private data; no credentials exposed; synthetic data only.

## 11. Remaining bottlenecks
Under the simulated slow DB: `/admin/oversight/tutors` 3.0 s, student `notifications` 2.7 s (sync on read), `students/me/dashboard` 2.0 s, `analytics/tutors/me/students` 2.0 s, `admin/oversight/summary` 1.6 s, `classes/summary` 1.2 s. CLS above 0.1 on profile edit (0.215) and student dashboard (0.149). All routes dynamic. 81 KB unpaginated `tutors/me/students`. Missing indexes (BLOCKED, proposal only). **Not measured:** production latency, cold starts, INP in real use, Lighthouse, large assignment/exam/event volumes.

## 12. Recommended EDU-PERF-002
1. Approve and apply the index proposal after checking production row counts (`CONCURRENTLY`).
2. Prisma `relationJoins` or hand-batched queries for dashboards and oversight endpoints.
3. Move notification sync off the read path.
4. Cut queries in `students/me/dashboard`, `classes/summary`, `admin/oversight/*`.
5. Measure real production latency and cold starts; co-locate API and database region; review `connection_limit` and pool timeout.
6. Static/ISR for public pages with defined invalidation.
7. Paginate `tutors/me/students`.
8. Review refresh and global rate limits (per user/session, not IP).
9. Remaining CLS on profile edit and student dashboard.
10. Repair the stale mocked Playwright specs listed in REGRESSION-RESULTS.

## 13. Confirmation
**No commit, push, deployment or production migration was made.** No schema migration was created; no index was created; no production database or credential was used. The only DDL ran on scratch objects in a throwaway local PostgreSQL. The first crawl's default-throttle result files were accidentally deleted and re-created (disclosed in BASELINE). `SMTP-CONFIG-TEMPLATE.txt` is untracked and not mine.
