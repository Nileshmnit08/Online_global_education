# EDU-COURSE-BUG-007 – Create My Course timeout: final report

**Status: PASS on a reproducible local cause. The tutor's production failure itself: NOT REPRODUCED (no production credentials; none may be created).**

## 1. Root cause
"The server took too long to respond." is the web client's 15 s per-request limit (`lib/api.ts`, code `TIMEOUT`, never retried). It is not a bug in the button: Create New Course is a plain link to `/tutor/courses/new`. The slowness comes from how much database work the tutor pages do per request:

- **N+1 queries in `GET /tutors/me/courses`** (`tutor-workspace.service.ts`): 1 lesson-count query plus 3 count queries *per course* (the last three added by EDU-COURSE-005). Measured: **44 SQL statements for 8 courses**, growing by about 5 per course.
- **Per-course fan-out on every tutor page** (`useTutorCourses`): for each course it also called `GET /courses/:id` (≈15 queries) and `GET /analytics/tutors/me/courses/:id` (≈9–12). My Courses with 8 courses ≈ **236–260 SQL statements**, all at once, through a connection-limited database pool.
- **Duplicated expertise** in `GET /tutors/me/courses/options`: each course created stores a linked copy of the expertise row and the endpoint returned all of them. The builder showed the same subject once per course, and the response grew with every course.

On a remote database (serverless API, Supabase) each statement costs a network round trip, so the cost multiplies with the number of courses. Simulated with a ~120 ms round-trip proxy and a pool of 2: the list request took 3.8–5.4 s for 8 courses alone, with the 8 detail requests at 3.1 s each on top.

## 2. Failing endpoint
Not confirmed in production. Closest measured: `GET /tutors/me/courses` (list) and the per-course `GET /courses/:id` calls made by the My Courses page. Unauthenticated probes of the deployed API were fast (health 1.1–2.0 s; options without token → 401 in 0.4 s). The cold-start/pool behaviour of the live deployment was not measured.

## 3. HTTP status and error details
Locally every request returned 200; the problem is latency and volume, not an error status. On the client the failure appears as `ApiError(code TIMEOUT, status 0)`.

## 4. Files modified (all uncommitted)
- `services/api/src/modules/tutor-workspace/tutor-workspace.service.ts` – `courses()` rewritten
- `services/api/src/modules/course-admin/tutor-courses.service.ts` – `options()` returns each subject/level once
- `services/api/src/modules/course-admin/tests/tutor-courses.spec.ts` – new unit test
- `apps/web/src/hooks/tutor.ts`, `apps/web/src/lib/tutor.ts` – `useTutorCourses` takes card fields from the list
- `apps/web/e2e/course-create-real.spec.ts` (new); `apps/web/e2e/tutor-students.spec.ts`, `apps/web/e2e/tutor-services.spec.ts` (stale mocks/text corrected, see §8)
- Docs/evidence: this report and `docs/evidence/EDU-COURSE-BUG-007/`

## 5. Exact fix
1. `courses()` now runs a fixed number of queries: courses (with subject and level names), enrolments, versions, then **one** lesson query (with `_count` of blocks and links) and **one** module `groupBy` for all relevant versions; counts are computed in memory. **44 → 16 statements; the count no longer grows with the number of courses.** The response additionally carries `educationLevelName`, `difficultyLevel`, `shortDescription` (existing fields unchanged).
2. `useTutorCourses` builds each card's detail from that list, so the per-course `/courses/:id` request is gone from all tutor pages. Page total ≈ 236–260 → ≈ 88 statements.
3. `options()` keeps one expertise row per subject and level (the declared row, not a course-linked copy).
Not done, by design: timeouts were not increased; no mock data replaced real data. The per-course analytics request (learner counts) is still made once per course; it is the next candidate if the page is still slow in production.

## 6. API test results
| Check | Result |
|---|---|
| `tsc --noEmit`, `nest build` | PASS |
| Full jest `--runInBand`, fresh DB | **PASS** – 101 suites, 560 tests (`jest-full-serial.log`) |
| New unit test: expertise listed once per subject/level | PASS |
| Existing course-creation / tutor-workspace / auth specs | PASS (in the full run) |

## 7. Frontend test results
| Check | Result |
|---|---|
| `tsc --noEmit` | PASS |
| Vitest | PASS – 406 passed, 2 skipped |
| `npm run build` | PASS |
| Mocked Playwright (tutor builder, services, students, workspace, courses, dashboard) | 45 passed, **1 failed**: `dashboard.spec.ts` "quick links lead to existing pages…" – a student-dashboard test (student navigation link not found). It does not touch the changed tutor code; not investigated and not run against the pre-change code, so whether it is pre-existing is NOT CONFIRMED |

## 8. E2E test results (real API, throwaway PostgreSQL, `next start`)
`apps/web/e2e/course-create-real.spec.ts`: **5/5 PASS** (run in three batches because the API rate-limits logins).
1. My Courses loads, and makes **0** per-course `/courses/:id` requests – PASS
2. Create New Course → builder loads, expertise shown once, DRAFT saved; verified `status=DRAFT` through the API; course appears in My Courses – PASS
3. Network failure (injected abort, the only non-real element): error state with Try again, retry then loads – PASS
4. Tutor with no expertise sees "Add your teaching expertise first" with an Update link – PASS
5. Security: anonymous → login redirect and 401 on options/create; tutor B creating with tutor A's subject → 403; tutor B's module/submit calls on tutor A's course → 403/404; tutor B's list excludes A's course – PASS

Test maintenance (not caused by the fix): `tutor-students.spec.ts` mocked the course list with `title = id` and relied on per-course detail mocks for names, so its mock was updated to carry real titles; `tutor-services.spec.ts` expected "No courses are linked to you yet", which the page no longer shows, now "Create your first course". Tracked screenshots regenerated by the mocked run were restored with `git checkout -- <exact paths>`.

## 9. Evidence
`docs/evidence/EDU-COURSE-BUG-007/`: `root-cause-measurements.md` (before/after statement counts and latencies), `01-my-courses-loaded.png`, `02-create-course-expertise-loaded.png`, `03-draft-saved.png`, `04-new-course-in-my-courses.png`, `05-network-failure-state.png`, `06-no-expertise-guidance.png`, `jest-full-serial.log`. The original failure screenshot from the report was not available to me.

## 10. Remaining blockers
- Production cause **NOT CONFIRMED**: needs a measurement on the deployed API with a real tutor account (timing of `/tutors/me/courses`, `/analytics/tutors/me/courses/:id`, and the database pool/region). If the fix is deployed and the error persists, check Vercel function region vs. database region and the Prisma `connection_limit`/pooler settings.
- Per-course analytics fan-out remains (see §5).
- One unrelated mocked-Playwright failure (§7).

No commit, push, deploy, schema migration or production access. All data synthetic on a throwaway local PostgreSQL.
