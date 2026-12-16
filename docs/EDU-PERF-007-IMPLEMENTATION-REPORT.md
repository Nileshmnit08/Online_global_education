# EDU-PERF-007 — Implementation Report: Tutor Progress page (`/tutor/progress`)

Status: **implemented locally, uncommitted, nothing staged, not deployed.** No migration, no index, no schema change, no environment or region change.
Audit and evidence: `docs/EDU-PERF-007-AUDIT.md`, `docs/evidence/EDU-PERF-007/`.

## 1. Root cause (with evidence)

`/tutor/progress` called `GET /api/v1/analytics/tutors/me/students`, which returns the full overview of **every** student of the tutor (14 fields each), and rendered one row per student. The page
uses three of those fields plus the id. The cost therefore grew with the roster, not with what is on screen:

| Students | Response | DB time for the aggregate | Browser: data usable (median / worst) | DOM nodes |
|---|---|---|---|---|
| 30 | 16 KB | 54 ms | 471 / 1,693 ms | 397 |
| 330 | 173 KB | 217 ms | 694 / 3,424 ms | 1,897 |
| 1,000 | 524 KB | 584 ms | 1,481 / 9,079 ms | 5,247 |
| 3,330 | 1,756 KB | 3,424 ms | 4,563 / 15,485 ms | 16,897 |

Ruled out with evidence (details in the audit): no request waterfall on the page (the one data call is independent; the app-wide auth refresh is shared and unchanged), no duplicate or refetched
requests, no polling, no avoidable rerenders at ordinary CPU, no bundle problem, and a shell that was already visible within about 300 ms. The "5.8 s → 1.6 s" figure from EDU-PERF-005 reproduces
(1.48 s median at 1,000 students, warm), but it does not hold for the first request after a process start (9.1 s) or beyond 1,000 students (4.6 s at 3,330, 15.5 s cold).

## 2. The change

A **paged, minimal endpoint** and a server-paged page.

`GET /api/v1/analytics/tutors/me/progress?page=<1..100000>&pageSize=<1..100>` (defaults 1 and 25)

```json
{ "items": [ { "studentId": "…", "overallCategory": "GOOD", "overallPerformanceScore": 69.86, "courseCompletionPercentage": 75 } ],
  "page": 1, "pageSize": 25, "total": 3330 }
```

* **Access** is exactly that of the sibling analytics routes (`JwtAuthGuard` + `RolesGuard`, roles `TUTOR`, `TEACHER`, `ACADEMIC_MANAGER`, `PLATFORM_ADMIN`, `SUPER_ADMIN`). The tutor is the authenticated user; the
  endpoint takes **no** tutor, student or course identifier. Scoping is unchanged: `listCourseIdsForTutor(actor.userId)`, then the aggregate restricted to students enrolled
  (`ACTIVE`, `IN_PROGRESS`, `COMPLETED`) in those courses.
* **Same arithmetic.** The SQL fragments of the existing aggregate are shared; only the `students` CTE gains `order by student_id limit … offset …` and the total is a `count(*)` over the unpaged CTE.
  Every figure is computed by the same `overviewFromInputs` function, so results are identical to the unpaged endpoint (proved for all 3,330 students, §4).
* **Statements:** 2 per request (course ids, then one aggregate), the same count as before; the aggregate now works on at most `pageSize` students. The total comes from the same statement.
* **Response headers:** `Cache-Control: private, no-store`. No shared cache can hold one tutor's data.
* **Validation:** a `TutorProgressQueryDto` with `@IsInt`, `@Min`/`@Max`; the global `ValidationPipe` (whitelist + forbid non-whitelisted) rejects unknown parameters. Values are bound as SQL parameters.
* **The old endpoints are unchanged** (`tutors/me/students`, the roster page from EDU-PERF-006, student detail), so no other consumer is affected.

Web: the page now renders a `TutorStudentProgress` component that shows its card and heading at once, requests one page (25 rows), shows loading, empty and error states (with "Try again"), dims the
table while the next page loads (`keepPrevious`), keeps visited pages for 30 s (`gcTime: 30_000`, per-user query keys), and shows a "Page X of Y · N students" pager only when there is more than one page.
Superseded page requests are aborted by the existing `AbortSignal` plumbing.

Students are still labelled by the first 8 characters of their id; that is deliberate privacy behaviour from EDU-PERF-004 and is unchanged.

## 3. Files changed (all uncommitted; nothing staged)

Modified
* `services/api/src/modules/learning-analytics/dto/learning-analytics.dto.ts` — `TutorProgressQueryDto`, page-size constants
* `services/api/src/modules/learning-analytics/interfaces/learning-analytics.interfaces.ts` — repository method `getStudentOverviewAggregatesPage`
* `services/api/src/modules/learning-analytics/learning-analytics.repository.ts` — shared `overviewRows`, paged SQL
* `services/api/src/modules/learning-analytics/learning-analytics.service.ts` — `getTutorProgressPage`
* `services/api/src/modules/learning-analytics/learning-analytics.controller.ts` — route `tutors/me/progress`
* `services/api/src/modules/learning-analytics/tests/in-memory-learning-analytics.repository.ts` — in-memory paged method
* `services/api/src/modules/learning-analytics/tests/tutor-students-summary.db.spec.ts` — 11 new real-PostgreSQL tests
* `apps/web/src/lib/tutor.ts` — path, types, row mapping
* `apps/web/src/app/tutor/[section]/page.tsx` — uses the new component; removed the old inline implementation and its now-unused imports

Created
* `apps/web/src/components/tutor/progress.tsx`
* `apps/web/tests/progress.test.ts` (4 Vitest tests)
* `apps/web/e2e/tutor-progress.spec.ts` (9 mocked-API tests)
* `apps/web/e2e/tutor-progress-real.spec.ts` (3 real-backend tests; skipped unless `E2E_REAL_API=1` and `E2E_PERF_SEED`)
* `docs/EDU-PERF-007-AUDIT.md`, `-IMPLEMENTATION-REPORT.md`, `-PERFORMANCE-COMPARISON.md`, `-SECURITY-REGRESSION.md`, `-MEMORY-REPORT.md`
* `docs/evidence/EDU-PERF-007/` (measurements, mutation check, Jest output)

Not mine and untouched: `SMTP-CONFIG-TEMPLATE.txt`.

## 4. Verification summary

| Check | Result |
|---|---|
| API `tsc --noEmit` / web `tsc --noEmit` | clean / clean |
| Full API Jest, fresh migrated database, `--runInBand` | **109 suites, 663 tests, all passed** (was 652; +11) — `api-jest-output.txt` |
| Learning-analytics suites | 32/32 |
| Mutation check of the new SQL (4 deliberate bugs) | all 4 caught (6 / 2 / 4 / 3 failing tests); file restored byte-identical — `mutation-check.txt` |
| Vitest | 421 passed, 2 skipped (was 417; +4) |
| Mocked Playwright `tutor-progress.spec.ts` | 9/9, three consecutive runs |
| Real-backend Playwright `tutor-progress-real.spec.ts` (3,330 students) | 3/3 |
| Real-API/real-PostgreSQL matrix (`after/http-xlarge.json`) | 36/36 PASS (see security report) |

Parity: the concatenation of every page (page sizes 25 and 100) equals the old full list for all 3,330 students — id, category, score, completion and order — with the same `total` on every page.

## 5. Results (local)

| | Before | After |
|---|---|---|
| Data usable, 1,000 students (median / worst) | 1,481 / 9,079 ms | 344 / 428 ms |
| Data usable, 3,330 students | 4,563 / 15,485 ms | 271 / 386 ms |
| API payload, 3,330 students | 1,758 KB | 3.9 KB |
| API HTTP p50 / p95, 3,330 students | 1,808 / 2,229 ms | 50 / 77 ms |
| DB statements per request | 2 | 2 |
| DB time, 3,330 students | 3,424 ms | 51 ms |
| DOM nodes / rows rendered | 16,897 / 3,330 | 378 / 25 |
| Main-thread blocking, 4× CPU | 1,292 ms | 1–136 ms |

Full tables, with medians, worst cases and the slow-network and slow-CPU runs: `docs/EDU-PERF-007-PERFORMANCE-COMPARISON.md`.

## 6. Decisions and trade-offs

* **Pagination, no search.** The page now shows 25 students at a time. Browser find-in-page no longer sees every student, and there is no filter on this page. The roster page (EDU-PERF-006) already has
  search; mirroring it here is a follow-up if wanted, not something the audit showed to be needed for the speed problem.
* **Kept `listCourseIdsForTutor` as its own statement.** Merging it into the aggregate would save one statement but would duplicate the access rule in a second place. It is the first candidate
  if production latency to the database remains the limit (see below).
* **A new endpoint rather than changing the old one**, so unrelated consumers keep their contract.
* **No indexes and no migrations.** At 3,330 students a page costs 51 ms of DB time; there is no evidence that justifies an index, and none is proposed.
* **Page size 25 and maximum 100** bound every response regardless of roster size; the limit is enforced on the server and cannot be bypassed.

## 7. Known limitations

* **Production is not verified.** I had no production credentials and created no accounts on the live database. Authenticated production timings are **NOT TESTED**. The modeled production API cost
  (two sequential statements across `iad1` ↔ Tokyo ≈ 1.9 s plus execution) is a model, not a measurement. The sub-500 ms API target is not expected to hold in production on the present topology
  whatever this page does; what the change removes is the roster-sized execution time (about 0.6 s at 1,000 students, 3.4 s at 3,330) and the transfer.
* Under emulated slow 4G the shell appears after 1.75 s because of JavaScript download and round trips, not because of this page. The "< 1 s shell" target is met locally, not on slow 4G.
* Every route is dynamically rendered with `cache-control: no-store`; an unauthenticated `GET /tutor/progress` costs 0.6–1.3 s from this machine. Platform-wide; not changed here.
* The first request to a freshly started API process is slow (a cold Prisma/connection start; 8.8–15.2 s at 1,000–3,330 students before the change). That is outside this page.
* DB time at a fixed page size is not strictly monotonic across tiers (planner choices differ per database); I report the values as measured.
* Seed data: tutor B has no students in the seeded performance data. Shared-student isolation (a student enrolled with both tutors) is covered by the Jest real-database tests, not by the browser tests.
* React renders are not directly profiled (production build); the DOM-mutation proxy and the INP numbers are reported instead.
* API memory was observed by RSS only; no heap snapshot (see the memory report).
* `student detail` pages still load the full submission payload; out of scope here.

## 8. Not done, by instruction

No commit, no push, no deploy, no migration, no index, no environment/region change, no paid AI call, no refactor of unrelated modules. Awaiting separate approval before any of these.
