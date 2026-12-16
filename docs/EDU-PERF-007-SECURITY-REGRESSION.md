# EDU-PERF-007 — Security and Regression Results

Scope: `GET /api/v1/analytics/tutors/me/progress` and the `/tutor/progress` page.
All results are from a **real API process and a real PostgreSQL** (embedded, throwaway, local; 3,330 students on the largest tier). Nothing was run against production and no account was created on the live
database. Status key: PASS / FAIL / BLOCKED / NOT TESTED. Raw data: `docs/evidence/EDU-PERF-007/after/http-xlarge.json`, `e2e-real.json`, `mutation-check.txt`, `api-jest-output.txt`.

## 1. How access is enforced

* Same guard stack as the neighbouring analytics routes: `JwtAuthGuard` then `RolesGuard` with `TUTOR`, `TEACHER`, `ACADEMIC_MANAGER`, `PLATFORM_ADMIN`, `SUPER_ADMIN`.
* The tutor is `actor.userId` from the verified token. The route accepts **no** tutor, student or course identifier. The only inputs are `page` and `pageSize`.
* Scope is derived server-side: `listCourseIdsForTutor(actor.userId)` → the students enrolled (`ACTIVE`, `IN_PROGRESS`, `COMPLETED`) in those courses. Every CTE of the aggregate joins that scoped student set, and the
  `limit/offset` apply to that set, so a page cannot reach students outside it.
* Parameters are validated by `TutorProgressQueryDto` (integers, `page` 1–100000, `pageSize` 1–100). The global `ValidationPipe` rejects unknown parameters. `page`, `pageSize` and the course ids are bound as
  SQL parameters, never concatenated.
* Response carries four fields per student (`studentId`, `overallCategory`, `overallPerformanceScore`, `courseCompletionPercentage`) and `Cache-Control: private, no-store`. No names, emails, courses,
  submissions or free text. (The previous response carried 14 fields per student.)

## 2. Real-API matrix (xlarge, 36 checks: 36 PASS, 0 FAIL)

Grouped as in `after/http-xlarge.json` (`securityMatrix`, `securityFailures: 0`).

**Parity and scoping (7)**

| Check | Result |
|---|---|
| Tutor A: pages of 25 concatenated equal the old list for every one of the 3,330 students (id, category, score, completion, order) | PASS |
| Tutor A: pages of 100 concatenated equal the old list | PASS |
| Tutor A: the same `total` (3,330) on every page | PASS |
| Tutor A: no student appears twice across pages | PASS |
| Tutor B: all pages equal B's own old list (B has 0 students in this seed) | PASS |
| Tutor B: none of tutor A's students on any page | PASS |
| Tutor B: `total` is B's own, not A's | PASS |

**Authentication, authorization and response shape (8)**

| Check | Result |
|---|---|
| Anonymous → 401 | PASS |
| Invalid token → 401 | PASS |
| Student → 403 | PASS |
| Parent → 403 | PASS |
| Admin (no courses of its own) → 200, no students, `total` 0 (not a global roster) | PASS |
| Tutor with no courses → 200, empty, `total` 0 | PASS |
| `Cache-Control: private, no-store` | PASS |
| Each item has exactly the four fields the page shows | PASS |

**Pagination bypass and injection attempts, each rejected with 400 (15)**

| Request | Result |
|---|---|
| `pageSize` = 101, 100000, 0, −5, 1.5, `abc` (6) | PASS ×6 |
| `page` = 0, −1, 100001, `abc` (4) | PASS ×4 |
| Unknown parameters `studentId`, `courseId`, `tutorId` (3) | PASS ×3 |
| SQL text in `page`, and in an unknown parameter (2) | PASS ×2 |

**Limits and compatibility (6)**

| Check | Result |
|---|---|
| `pageSize=100` allowed, returns ≤ 100 | PASS |
| Page past the end → 200, no students, real `total` | PASS |
| No request returned more than 100 students | PASS |
| Old endpoints still answer tutor A | PASS |
| Old endpoints still refuse a student (403) and tutor B's access to A's student detail (403) | PASS |
| Tutor B cannot read A's students through the new route by any parameter (400) | PASS |

## 3. Database-level isolation (Jest, real PostgreSQL, `tutor-students-summary.db.spec.ts`)

Fixtures: tutor A 8 students, tutor B 3 (with one student shared with A), tutor C 0 (a course, no students), plus users with no profile and an admin.

| Test | Result |
|---|---|
| Pages for sizes 1/3/5/8/100 equal the unpaged list, same total on every page | PASS |
| Sizes [3,3,2]; page past the end `{items: [], page: 4, pageSize: 3, total: 8}`; defaults 1 / 25 | PASS |
| Exactly four fields per item; pinned values for a known student (`GOOD` / 69.86 / 75) | PASS |
| A student with no figures → `INSUFFICIENT_DATA` / null / null (incomplete records) | PASS |
| Tutor B sees only its 3 students (equal to its full list); a student only tutor A has is not in B's pages | PASS |
| No profile / tutor with no students / admin → `{items: [], total: 0}` | PASS |
| 2 raw statements per request (1 for a user with no courses) | PASS |
| The unpaged endpoint is unchanged | PASS |

Mutation check (deliberately broken SQL; a test that cannot fail proves nothing): offset ignored → 6 failing; order reversed → 2; total dropped → 4; page not cut → 3. All four were caught, and the file was
restored byte-identical (`restored identical: True`).

## 4. Browser access checks (real backend, `tutor-progress-real.spec.ts`)

| Check | Result |
|---|---|
| Tutor A: one progress request `?page=1&pageSize=25`, ≤ 25 rows, < 16 KB, no call to the heavy endpoints | PASS |
| Tutor B and a tutor with no students see none of A's students; both show the empty state | PASS |
| Anonymous visitor to `/tutor/progress` ends at `/login` | PASS |
| Student visiting `/tutor/progress` ends at `/student/dashboard` and makes **no** progress API call | PASS |
| Direct URL and refresh: the page loads and asks once | PASS |

Cache safety: query keys include the user id (`[user.id, path]`); a different login does not see the previous user's cached page. Server responses are `private, no-store`.

## 5. Regression coverage (task §7)

| Scenario | Evidence | Result |
|---|---|---|
| Tutor with no students | real: empty state; Jest: `total 0` | PASS |
| Small / hundreds / 1,000+ students | tiers 30, 330, 1,000, 3,330 — 25 rows, 378 DOM nodes at every tier | PASS |
| Large submission history | not on this page; the endpoint reads aggregates only. Student-detail pages are out of scope. | NOT APPLICABLE |
| Incomplete progress records | student with no figures → "Not enough data", "—", "—" (Jest + Vitest + mocked) | PASS |
| Search / filters | this page has none (decision documented) | NOT APPLICABLE |
| Pagination | Next / Previous, cached Previous, last short page, past-the-end clamp (mocked + real) | PASS |
| Failed API, then retry | mocked: error state, "Try again", recovers; persistent failure shows no rows | PASS |
| Slow network | emulated slow 4G: usable 2.2 s; mocked slow response shows loading state | PASS |
| Request timeout | the shared `api()` timeout path is unchanged and not re-tested here | NOT TESTED |
| Direct URL and refresh | mocked + real | PASS |
| Unauthorized and cross-tutor access | sections 2–4 | PASS |
| Repeated navigation dashboard → students → progress | 100 cycles, no growth in nodes or listeners (memory report) | PASS |
| Existing suites | full API Jest 109/109 suites, 663 tests; Vitest 421 passed, 2 skipped; `tutor-progress.spec.ts` 9/9 | PASS |
| Previously failing mocked Playwright specs (`mocked.spec.ts` ×3, `tutor-evaluation`, `tutor-reviews`, `tutor-account`) | pre-existing and unrelated; not re-run in this sprint | NOT RE-RUN |

## 6. Findings

No security defect was found. Residual notes:
* Admin roles reach the route by design (they match the sibling analytics routes) and receive only their own (empty) scope.
* Rate limiting is the platform's existing throttler; this route adds none of its own.
* Production authorization behavior is **NOT TESTED** (no production credentials); the guards and the validation pipe are the same code path as the sibling routes already live.
