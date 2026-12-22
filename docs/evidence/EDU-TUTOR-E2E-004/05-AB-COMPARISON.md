# EDU-TUTOR-E2E-004 — Baseline (A) and current branch (B) comparison

- **A** = `8b78c44`, a clean worktree with its own `node_modules` copy and its own `.next`.
- **B** = the working tree: `b117ecb` (E2E-002 + E2E-003) plus uncommitted E2E-004, plus uncommitted ADMIN-USERS-002 and other work that is not part of this sprint.
- Both sides ran `next build` then `npx playwright test` (2 workers, mocked API), on the same machine, one after the other.

## Browser (Playwright, full suite)

| | A | B (first run) |
|---|---|---|
| Build | PASS | PASS |
| Passed | 622 | 662 |
| Failed | **42** | **46** |
| Skipped (real-API specs gated by env) | 220 | 227 |
| Duration | 24.3 min | 20.6 min |

B runs more tests because it contains specs A does not have (E2E-002/003/004 tests and untracked specs).

### The 4 failures only in B, each investigated

| Test | Cause | Class | Outcome |
|---|---|---|---|
| `mocked.spec.ts` › attendance shows what the class registers recorded… | My new test recorded every URL containing `/attendance`, including the page's own address `/student/analytics/attendance`, which is not an API call | Test defect (E2E-004, mine) | Filter limited to `/api/v1/` requests, plus a check that at least one call was seen. The intent (only the "me" endpoint, never a student id) is unchanged. **PASS on rerun.** |
| `mocked.spec.ts` › attendance that fails to load says so, with a retry | My new test expected the server's text. The app deliberately shows its standard 5xx wording ("Could not load this / The service is unavailable right now") on every page | Test defect (E2E-004, mine) | Now checks the alert, the "Try again" button, no rate card and no "0%". **PASS on rerun.** |
| `live-classes.spec.ts` › tutor live-classes replaces Coming Soon… | A real page error: `Cannot read properties of undefined (reading 'length')`. E2E-003 (`b117ecb`) put the attendance register on a started class's details page. This spec's catch-all mock answered the register request with a notifications payload, so `participants` was missing. | New regression of the **test suite**, introduced by E2E-003. Stale mock; the production API always returns `participants`. | The spec now answers the register route with the API's shape and asserts the register is shown. `errors == []` is still required. **PASS on rerun.** |
| `admin-queues.spec.ts` › a list that never answers times out… | The spec is **untracked and absent from A**; it belongs to other uncommitted admin-queue work, not E2E-004. It mocks a 17 s delay but expects "taking too long", while the client's `REQUEST_TIMEOUT_MS` is 25 s (unchanged since A). The page correctly waits and shows the empty list. | Test defect in another sprint's uncommitted spec. Not a regression. | **Not changed** (not this sprint's file). The owner should either raise the delay above 25 s or test with a shorter client timeout. Reproduced on an isolated rerun. |

Rerun log for the fixed tests: `pw-b-rerun5.log` (23/23 passed: all `student analytics` tests and all `live-classes` tutor tests).

### The 42 failures in both A and B

Each failed **at the same assertion, with the same error, on A and on B**. They are **existing baseline failures**: none is caused by E2E-002, E2E-003 or E2E-004. The CSVs with the first error per test are `pw-errors-A.csv` and `pw-errors-B.csv`.

| Group | Tests | Cause found | Class |
|---|---|---|---|
| Sidebar landmark renamed | `mocked` role navigation ×4, `dashboard` quick links, `mocked` session-expiry, `mocked` sidebar Earnings, `tutor-evaluation` sidebar highlight | The specs look for `navigation "Student navigation"`; the shell is labelled `"{Portal} Main"` since i18n commit `91605b6` (EDU-WEB-041), which is in A | Existing baseline (spec drift) |
| Lesson player | `lesson-player` ×2, `mocked` courses-and-learning ×2 | The controls the specs wait for (`Mark Complete`, `Back to curriculum`, empty-course text) are not on the unified player (EDU-LEARNING-RESUME-LESSON-001, in A) | Existing baseline (spec drift) |
| Admin tutors list perf | `admin-tutors-perf` ×6 | Expected count/timeout texts are not on the page | Existing baseline |
| Course AI states | `course-ai-states` ×3 | `ai-unavailable` / `ai-error` text differs | Existing baseline |
| Tutor account save errors | `tutor-account` ×3 | The alert wording differs from the spec | Existing baseline |
| Tutor students dashboard | `tutor-students` ×3 | Card markup or wording differs (the `rounded-2xl` ancestor locator) | Existing baseline |
| Tutor portal / courses | `mocked` tutor portal ×4, tutor courses ×2 | Controls or text the specs expect are missing (subject filter option, disabled reorder button, materials text) | Existing baseline |
| Assignments / course builder / services / reviews | `tutor-assignments` ×2, `tutor-course-builder`, `tutor-services`, `tutor-reviews` | Expected labels or buttons absent | Existing baseline |
| Layout | `mocked` responsive: tutor 360 (the mobile menu dialog intercepts the click), admin 768 and 1280 (horizontal overflow) | Real layout issue on admin pages, already on A | Existing baseline (application defect, not new) |
| Home / admin live classes | `home` title/lang attribute, `live-classes` admin coming-soon preview | Content changed after the spec was written | Existing baseline |

Only the first two groups have a root cause traced to a specific commit. The others are classified by matching symptoms on A and B. Their individual causes were **not traced** in this sprint, because none of them changed between A and B.

## API DB suites (34 suites, each on its own fresh throwaway database)

Every suite ran on a new local database (127.0.0.1:55437), built from migrations 0001–0038 plus `seed-rbac-roles.sql`, and dropped afterwards. Both sides use the same Prisma client, generated from the current schema. Results: `db2-A/summary.json`, `db2-B/summary.json`.

A first attempt (`db-A`, `db-B`) is **invalid** and is kept only as a record. My harness named the databases with digits, which `mkdb.js` refuses, so no database was built and every suite failed. That was a test-infrastructure error, not an application result.

| | A | B |
|---|---|---|
| Passed | 387 | 385 |
| Failed | 10 | 13 |
| Tests | 397 | 398 (the new profile-race test) |

| Suite › test | A | B | Class | Notes |
|---|---|---|---|---|
| `classes-access` › 403 to the wrong role… | FAIL | PASS | Baseline failure, fixed (spec drift) | Learn Mode lets a tutor use the student route. The spec now expects 404 for a class that isn't theirs. The `secret-room` (no link) check is kept. |
| `course-discovery` › enrols once, only into open courses… | FAIL (201) | PASS | **Baseline application defect, fixed** | A tutor could enrol as a learner on their own course. Now 403. |
| `course-discovery` › gives an enrolled student no staff-only material… | FAIL | PASS | Follows from the defect above | — |
| `account-admin` › limits a platform administrator with user.manage… | FAIL (200 where 403 expected) | FAIL (403 where 201 expected) | **ADMIN-USERS-002 (not this sprint)** | Fails on both sides at different steps. On A a platform administrator can do more than the spec allows. ADMIN-USERS-002 now refuses even creating a student. Owner to reconcile. |
| `account-admin` › takes a revoked role away at once… | PASS | FAIL (403) | **ADMIN-USERS-002** | Uncommitted `account-admin.service.ts` change |
| `cli/admin-access` ×3 | PASS | FAIL | **ADMIN-USERS-002** | The bootstrap now creates a PLATFORM_ADMIN (deliberate change in `bootstrap-admin.ts`). The spec still expects SUPER_ADMIN, and `reset-admin-password` still resets only a SUPER_ADMIN, so an administrator created by the new bootstrap **cannot be reset by the CLI**. That is a functional gap, not only a stale spec. |
| `tutor-verification` › tutor-and-admin cannot decide own application | PASS | FAIL (403, spec expects 400) | **ADMIN-USERS-002** | Validation order changed: self-decision is now refused before the body is validated |
| `tutor-verification` › suspended tutor blocked… | PASS | FAIL (400) | **ADMIN-USERS-002** | New rule: a suspension reason needs at least 5 characters. The spec's setup sends a shorter reason. |
| `course-ai` › status available to tutors… returns no secrets | FAIL | FAIL | Existing baseline | The status now also returns `reason`. The spec's exact key list predates it. No secret is in it. |
| `course-catalogue-item` ×5 | FAIL | FAIL | **Test environment** | The spec takes `select id from education_levels limit 1`. A database built from migrations alone has no education levels (they come from the catalogue seed), so `id` is undefined. |

Six DB specs (`academic-integrity`, `tutor-assignments`, `course-lifecycle`, `course-ai`, `course-content`, `tutor-expertise`) approved a tutor whose application was never submitted. ADMIN-USERS-002 only approves submitted applications. Their setup now submits first, and they **pass on B**. On A they pass without that change, because A approves from any state.

**ADMIN-USERS-002 investigation result:** every B-only DB failure is in files only ADMIN-USERS-002 changes (`cli/bootstrap-admin.ts`, `account-admin.service.ts`, `tutors.service.ts`/`dto`, `users.*`). E2E-004 touches none of them. ADMIN-USERS-002 is not part of any commit, and its failures are **unresolved, for its owner**.

## API unit suite (jest, no database) and web unit suite (vitest)

| | A | B |
|---|---|---|
| API jest | 94 suites pass, **1 fail** (`file-sharing.spec.ts`: parses a relative link without a base) | **104 suites, 462 tests, 0 failures** |
| API jest "worker failed to exit gracefully" warning | 1 | 1 (pre-existing; not introduced) |
| Web vitest | 57 files, 547 tests, 0 failures | **59 files, 562 tests, 0 failures** |

The A-only `file-sharing` failure is a baseline test defect, fixed in `b117ecb`.

## Side effect handled

Every full Playwright run rewrites tracked PNGs under `docs/evidence/**` and `docs/frontend/screenshots/**` (15 files this run). They were restored from the pre-run backup. `git status -- docs` now equals the pre-run state, except for this evidence folder.
