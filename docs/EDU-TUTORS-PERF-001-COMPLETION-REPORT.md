# EDU-TUTORS-PERF-001 — Completion Report: `/admin/tutors`

Sprint state: **code complete locally, not committed, not pushed, not deployed, no migration applied.** Waiting for explicit authorization before any next step.

Baseline: [EDU-TUTORS-PERF-001-BASELINE.md](EDU-TUTORS-PERF-001-BASELINE.md).
Raw evidence: [docs/evidence/EDU-TUTORS-PERF-001/](evidence/EDU-TUTORS-PERF-001/).

## 1. Summary

The biggest cost on this page in production is the number of DB statements per request, not the CPU time. Each statement is a round trip of ≈0.77 s from Vercel iad1 to the Tokyo database.

This sprint cut the statements behind the page as follows:

| Request | Before | After |
|---|---|---|
| list | 6 | 2 |
| summary | 3 | 2 |
| profile | 3 requests, 25 statements | 1 request, 2 statements |

In the latency simulation:
- The list went from ≈4.6 s to ≈1.6 s.
- Opening a tutor profile went from ≈19.9 s (modeled, 3 sequential requests) to ≈1.6 s.

It also fixed six pre-existing defects, including tutor performance class counts that were always 0.

## 2. Standards and pre-flight

`docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` **do not exist in the repository**, and there is no `CLAUDE.md`. The work followed the sprint brief and the conventions of the earlier `EDU-PERF-00x` reports.

Existing uncommitted work from earlier sprints was left untouched.

## 3. Environments and data labels

- **Production (public):** measured, unauthenticated requests only.
- **Lab:** measured on a local production build with a disposable Postgres and synthetic data (2,036 tutors).
- **Simulated:** the lab plus a calibrated 0.77 s DB round trip.
- **Modeled:** arithmetic from measured parts.

There is **no field (RUM) data**. All Web Vitals below are lab values.

## 4. Root causes

1. **Sequential DB round trips.** The causes were:
   - Prisma nested `include`/`select` without `relationJoins`, so each relation is a separate statement.
   - Separate `count`, `findMany` and teaching-stats queries.
   - `connection_limit=1`, which turns `Promise.all` into serial work.
2. **Profile waterfall.** The detail panel mounted the verification panel, which then fetched `/performance` and `/review` one after the other. That is 3 requests and 25 statements.
3. **Region distance.** Functions run in iad1 while the DB is in Tokyo. This sprint did not change it (see §12).
4. **Client:** an extra list request when a filter changes on page > 1, and a debounce race.

## 5. Changes made

### API (`services/api`)

- **[academic-oversight.service.ts](../services/api/src/modules/academic-oversight/academic-oversight.service.ts)**
  - The tutor list is **one SQL statement**. It covers:
    - Page rows, with `count(*) over ()` for the total.
    - Search: each word is matched with ILIKE, and `\ % _` are escaped.
    - Account and verification filters.
    - Course and student teaching stats.
  - A separate count runs only when the requested page is past the end.
  - The tutor profile is **one statement**. It returns:
    - User, profile and courses.
    - Performance.
    - Verification data: qualifications, languages, counts, documents without storage references, and reviews.
- **[tutor-course-access.ts](../services/api/src/modules/learning-content/tutor-course-access.ts)**
  - Extracted `teachingSourceSql` and `teachingStatsSql` so that the list and the existing stats share one definition.
  - The SQL is unchanged.
- **[tutor-performance.sql.ts](../services/api/src/modules/tutors/tutor-performance.sql.ts)** (new)
  - A single-statement performance aggregate, shared by the profile and `/admin/tutors/:id/performance`.
- **[admin-tutor-management.service.ts](../services/api/src/modules/tutors/admin-tutor-management.service.ts)**
  - `getSummary()` and `getPerformance()` are each one statement.
  - Live classes are now counted by **tutor profile id** (bug fix).
  - The unrelated platform-wide course-version count was removed. No consumer used it.

Response shapes are unchanged except for the additive `profile.id`, `performance` and `verification` fields on the profile response, and the removal of the unused `publishedPlatformCoursesRef`.

`/admin/tutors/:id/review` is unchanged. Other screens still use it.

### Web (`apps/web`)

- **[people.tsx](../apps/web/src/components/admin-academic/people.tsx)** and **[AdminTutorVerificationPanel.tsx](../apps/web/src/components/admin-academic/AdminTutorVerificationPanel.tsx)**
  - The panel renders from the profile response, with no extra fetches.
  - Qualification fields are corrected.
  - Document access is a mutation that shows its own error and is disabled while pending. It is never auto-retried.
  - Decisions still invalidate all queries, so verification and account status are never served stale.
- **[shared.tsx](../apps/web/src/components/admin-academic/shared.tsx)** (`PagedList`)
  - The page resets to 1 in the same render as a filter change, so the old page is never requested.
  - The debounce no longer fires on mount.
  - The previous rows stay visible, dimmed with `aria-busy`, while the next page loads.
  - **The students list shares this component** and gets the same behaviour.
- **[oversight.ts](../apps/web/src/lib/oversight.ts)**: types for the new fields.

### Tests

- **[admin-tutors-page.db.spec.ts](../services/api/src/modules/academic-oversight/tests/admin-tutors-page.db.spec.ts)** (new): 6 DB tests that run only with a local `TEST_DATABASE_URL`.
- **[admin-tutor-management.spec.ts](../services/api/src/modules/tutors/tests/admin-tutor-management.spec.ts)**: updated for the new query shape, plus summary and 404 tests.
- **[admin-tutors-perf.spec.ts](../apps/web/e2e/admin-tutors-perf.spec.ts)** (new): 19 Playwright tests with a mocked API.

## 6. API / network results

### 6.1 DB statements per request

Measured, including 1 auth statement.

| Request | Before | After |
|---|---|---|
| list | 6 | **2** |
| summary | 3 | **2** |
| profile (detail) | 8 | **2** |
| performance | 8 | **2** |
| review | 9 | 9 (no longer called by this page) |
| **Profile open, total** | **3 requests / 25 statements** | **1 request / 2 statements** |

### 6.2 Simulated production p50 (ms)

| Request | Before | After |
|---|---|---|
| list | 4,630–4,690 | **1,565–1,639** (p95 ≈2.3 s on first-time statement prepare) |
| summary | 2,325 | **1,561** |
| profile | 6,164 + 6,137 + 7,630 sequential ≈ **19.9 s (modeled)** | **1,577** |
| performance (endpoint) | 6,137 | 1,546 |

Single-connection page simulation:
- **Before:** the page failed (summary 503, list aborted).
- **After:** the page loads. The list took 8.3 s and summary 9.8 s, still queued behind shell and refresh requests. See `shared-connection-evidence.txt`.

### 6.3 Lab latency (ms, direct DB)

| Request | Before p50/p95 | After p50/p95 |
|---|---|---|
| list p1 | 32.4 / 39.9 | 32.3 / 53.2 |
| list p50 | 32.1 / 42.1 | 57.4 / 77.2 |
| search | 60.6 / 82.0 | 59.6 / 77.1 |
| summary | 16.0 / 29.7 | 33.6 / 37.9 |
| profile | 27.8 / 34.4 | 29.9 / 43.9 |

Honest note: with near-zero network latency, a few single-statement queries are **slower locally** than the old multi-statement versions. Examples:
- Deep page offsets compute the window count over every row.
- Summary runs one json aggregate.

That cost is tens of milliseconds. Each statement removed saves ≈770 ms in production, so the trade is strongly positive there.

### 6.4 Payload

- List: 4,693 B.
- Profile: 1,537 B. It was 703 B, but it now replaces the 395 B performance call and the 2,612 B review call.

## 7. Frontend results (lab, direct DB)

| Scenario | Before | After |
|---|---|---|
| A. Initial navigation, data visible | 260–274 ms | 198–315 ms |
| LCP / CLS / TBT | 188 / 0 / 0 | 176–316 / 0 / 0 |
| JS decoded | 729,902 B | 730,120 B (+218 B) |
| D. Search | 1 req, 342–386 ms, INP 40–48 | 1 req, 280–303 ms, INP 32 |
| E. Filter | 1 req | 1 req |
| **F2. Filter change on page 3** | **2 req** | **1 req** |
| **G. Open profile** | **3 sequential req** | **1 req, 84–119 ms** |
| H. Document access | 1 req | 1 req (errors now shown) |
| J. Back/forward | 0 req | 0 req |
| K. Mobile 390 px | no overflow, CLS 0 | no overflow, CLS 0 |

Local timings vary by ±100 ms between runs. The reliable gains are the request and statement counts.

## 8. Backend / database

- No Prisma `select *` remains on the list or profile path. Only the needed columns are read.
- Pagination is on the server, using offset/limit with a stable `created_at desc, id desc` order.

EXPLAIN ANALYZE results (disposable DB only):

| Query | Execution | Planning |
|---|---|---|
| list page 50 | 36.2 ms | 8.6 ms |
| summary | 11.9 ms | 3.2 ms |
| profile | 10.3 ms | 9.6 ms |

The plans show sequential scans on:
- `student_course_enrolments` by `course_id` (30k rows). This was already present in the previous stats query.
- `assignment_evaluations` by `evaluator_id`.

**Index proposal (not applied; needs migration approval):**
- `student_course_enrolments(course_id, status)`
- `assignment_evaluations(evaluator_id)`

These matter only as the tables grow, because round trips dominate today.

## 9. Memory (lab, after build)

The page was cycled through list, search, filter, paging, profile open/close and a failed request. The heap was measured after forced GC.

| Run | Heap after GC | DOM nodes | Listeners | Documents | Page errors |
|---|---|---|---|---|---|
| 20 cycles, unique search terms | 7.95 → 8.41 MB (59.4 KB/cycle) | 1,136 constant | 408 constant | 1 | 0 |
| 40 cycles, 20 repeating terms | 7.92 → 8.81 MB (36.1 KB/cycle overall; ≈20 KB/cycle over cycles 20–40) | 1,136 constant | 408 constant | 1 | 0 |

DOM nodes, listeners and documents are flat, so there is **no detached-DOM or listener leak**. The heap still grows slightly, but the growth slows when keys repeat. That fits React Query cache entries (each held for its 5-minute gcTime) rather than a leak.

This attribution was **not proven**: no run lasted beyond gcTime. A baseline memory run was **not tested**.

## 10. Error and loading behaviour

These behaviours already existed in `api.ts` and the React Query setup, and were verified by the Playwright tests:
- 15 s timeout.
- Abort on unmount.
- One retry only for idempotent 5xx/network errors.
- No retry for 4xx, timeouts or mutations.
- Friendly messages with no server detail or stack traces.
- A "Try again" action.

The panel's document-access error is new to this sprint.

No caching was added for verification or account status.

## 11. Quality gates

| Gate | Result | Evidence |
|---|---|---|
| No duplicate requests on filter/page change | **PASS** | F2 went from 2 requests to 1 (browser-after.json). Playwright "filter change on page 3 requests page 1 only". |
| Debounced search, one request | **PASS** | D: 1 request. Playwright debounce test. |
| Server-side pagination | **PASS** | SQL offset/limit with window total. DB spec paging tests. |
| Profile no longer a waterfall | **PASS** | G: 1 request. Playwright "profile is a single request". |
| API p95 < 500 ms (lab) | **PASS** | All list/summary/profile p95 ≤ 77.2 ms (results-after.json) |
| API p95 < 500 ms (production) | **FAIL** (simulated) | Simulated p50 is ≈1.55–1.64 s, because 2 statements × 0.77 s is the floor while functions are in iad1 and the DB is in Tokyo |
| Interactive < 2 s (lab) | **PASS** | Data visible in 198–315 ms |
| Interactive < 2 s (production, full load) | **FAIL** (modeled) | Shell ≈0.3 s + refresh ≈4.6 s + list ≈1.6 s. The refresh endpoint and the region are outside this sprint. |
| Interactive < 2 s (production, profile / client nav) | **PASS** (simulated) | Profile ≈1.58 s simulated. Client navigation without refresh ≈1.6 s. |
| Authenticated production measurement | **BLOCKED** | No credentials. Preview URL behind Vercel SSO. |
| LCP ≤ 2.5 s / CLS ≤ 0.1 / INP ≤ 200 ms (lab) | **PASS** | LCP ≤ 316 ms, CLS 0, INP 32 ms (lab) |
| Web Vitals (field) | **BLOCKED** | No RUM data |
| No memory leak (DOM/listeners) | **PASS** | Nodes 1,136 and listeners 408 constant over 40 cycles |
| No heap growth | **FAIL** (strict) | +0.89 MB over 40 cycles, slowing. Likely cache-bounded but not proven (§9). |
| Baseline memory comparison | **NOT TESTED** | Baseline build replaced before the harness was ready |
| Error states 401/403/404/429/500/502/503/504, offline, timeout, Slow 3G | **PASS** | admin-tutors-perf.spec.ts, 19/19 |
| Mutations never auto-retried | **PASS** | Playwright document-access failure test, 1 attempt |
| No secrets / stack traces / storage refs exposed | **PASS** | Playwright leak assertions. DB spec asserts no storage reference. Evidence scanned for credentials. |
| Listing, search, filters, paging, profile, verification panel | **PASS** | DB spec 6/6, Playwright 19/19 |
| Approve / reject / suspend / document access (existing flows) | **PASS** (mocked) | admin-queues + admin-accounts + admin-cms Playwright, 59 passed |
| Role access (admin roles only) | **PASS** | DB spec refuses students. Controller role guards unchanged. |
| Audit logs on decisions | **PASS** (unchanged code) | No decision or audit code was modified |
| Mobile | **PASS** | K: 390 px, no overflow, CLS 0 (shot-after-mobile.png) |
| API typecheck / web typecheck | **PASS** | `tsc --noEmit` clean for both |
| API build / web build | **PASS** | Both succeed |
| API unit tests | **PASS** | 94 suites / 408 tests passed (DB suites skipped without a test DB) |
| Web unit tests | **PASS** | 46 files, 486 passed, 2 skipped |
| Targeted DB tests | **PASS** | 4 suites / 26 tests |
| Broader DB tests (tutors module) | **FAIL** (not caused here) | 2 suites fail in `tutor-expertise.db.spec` and `tutor-verification.db.spec`: draft 409, 403 vs 400 on self-decision, and suspend reason ≥ 5 characters. They come from uncommitted ADMIN-USERS-002 changes in `tutors.service.ts`, which this sprint did not touch. |
| Existing mocked e2e (admin subset) | **FAIL** (pre-existing) | 3 failed: nav label "Admin navigation" is now "Admin Main", and overflow on `/admin/assignments`. Not caused by this sprint. |
| Lint | **BLOCKED** | No lint script or ESLint config in `apps/web` or `services/api` |

## 12. Recommendations (need approval; not done)

| Change | Expected benefit | Approval needed |
|---|---|---|
| Move Vercel functions from iad1 to hnd1 (Tokyo), next to the Supabase pooler | Each DB round trip drops from ≈0.77 s to tens of ms. This is the only way to meet p95 < 500 ms in production. Affects every page. | Region/architecture change |
| Reduce `/identity/refresh` (≈6 statements) and the admin shell requests (the admin calls `students/me/notifications/unread-count`) | About 4–5 s off every hard load in production | Separate sprint (outside `/admin/tutors`) |
| Indexes `student_course_enrolments(course_id, status)` and `assignment_evaluations(evaluator_id)` | Removes sequential scans as data grows | Migration |
| Prisma `relationJoins` preview | Fewer statements across the whole API | Global change |
| Make the root layout's locale lookup static where possible | Lets shells be cached at the edge | Architecture |
| Collapse `/admin/tutors/:id/review` (9 statements) the same way | Faster for the screens that still use it | Next sprint |

## 13. Pre-existing issues found but not fixed

- `tutor_reviews.tutor_id` has a foreign key to the legacy `tutors` table, not to `tutor_profiles`. Reviews created against profile ids may fail the FK.
- One console `404 Not Found` resource error appears in the admin shell, both before and after. Its source was not identified.
- `refetchOnWindowFocus` refetches 5 queries after 30 s. This is the intended freshness behaviour, so it was left as is.
- The ADMIN-USERS-002 DB-test failures and the mocked e2e drift listed in §11.

## 14. Files changed

Modified:
- `services/api/src/modules/academic-oversight/academic-oversight.service.ts`
- `services/api/src/modules/learning-content/tutor-course-access.ts`
- `services/api/src/modules/tutors/admin-tutor-management.service.ts`
- `services/api/src/modules/tutors/tests/admin-tutor-management.spec.ts`
- `apps/web/src/components/admin-academic/AdminTutorVerificationPanel.tsx`
- `apps/web/src/components/admin-academic/people.tsx`
- `apps/web/src/components/admin-academic/shared.tsx` (also used by the students list)
- `apps/web/src/lib/oversight.ts`

Added:
- `services/api/src/modules/tutors/tutor-performance.sql.ts`
- `services/api/src/modules/academic-oversight/tests/admin-tutors-page.db.spec.ts`
- `apps/web/e2e/admin-tutors-perf.spec.ts`
- `docs/EDU-TUTORS-PERF-001-BASELINE.md`
- `docs/EDU-TUTORS-PERF-001-COMPLETION-REPORT.md`
- `docs/evidence/EDU-TUTORS-PERF-001/*`

Not changed: schema, migrations, environment files, deployment configuration, region.

## 15. Restrictions compliance and next steps

| Restriction | Status |
|---|---|
| Git commit, push, deploy | None done |
| Migrations | None. The index proposal only. |
| Live data | No production writes. No accounts created on live Supabase. Only public, read-only requests sent to production. |
| Secrets | No secrets in source, logs or evidence. The throwaway DB password exists only in the scratchpad. |
| Scope | Limited to `/admin/tutors` and its direct dependencies. The shared `PagedList` change also affects the students list, which is noted above. |

Awaiting explicit authorization for any of:
- Commit and push.
- Deploy.
- The index migration.
- A region change.
- A follow-up sprint.
