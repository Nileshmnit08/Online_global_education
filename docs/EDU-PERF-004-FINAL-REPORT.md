# EDU-PERF-004 — Final Report: Tutor Portal performance, reliability and security

**Branch:** `main`, working tree only. **Nothing was committed, pushed, deployed or migrated** (item 15). Supporting documents: ROUTE, NAVIGATION, FRONTEND, API, DATABASE and REGION audits; OPTIMIZATION, SECURITY and E2E results; evidence in `docs/evidence/EDU-PERF-004/`.

**Headline.** The tutor portal's page-open time is dominated by the number of sequential database statements, each costing ≈ 0.75 s on the current production path (browser → Vercel Mumbai → API in Washington DC → Supabase in Tokyo). I cut the statements and requests the portal needs by two-thirds (4065 → 1380 statements and 525 → 263 API calls across 37 routes), removed every modeled timeout (13 routes over the 15 s limit → 0), made expertise saving one request, fixed layout shifts and a few navigation faults, and verified it against a real local backend. **The production targets are not met yet**: the modeled worst routes are still ≈ 13 s, and no production number was measured. The decisive remaining step is the API function-region change, which needs your approval.

## 1. Sidebar route inventory

| Entry | Route | Status |
|---|---|---|
| Dashboard | `/tutor/dashboard` | link, works |
| My Courses | `/tutor/courses` | link, works |
| My Students | `/tutor/students` | link, works |
| Class Schedule | `/tutor/classes` | link, works |
| Live Classes | `/tutor/live-classes` | link, works |
| Assignments | `/tutor/assignments` | link, works |
| Student Performance | `/tutor/progress` | link, works |
| Reviews & Ratings | `/tutor/reviews` | link, works |
| Earnings | `/tutor/earnings` | **honest placeholder**: shown disabled with a "Soon" badge; the page says "Earnings are not available yet … Payments have not been built". No payments feature exists, none was invented |
| Messages | `/tutor/messages` | link, works |
| Notifications | `/tutor/notifications` | link, works |
| Profile & Settings | `/tutor/profile` | link, works |

37 routes were audited in all (ROUTE-AUDIT); detail pages for submissions, evaluations, class manage and student sub-pages were not individually timed.

## 2. Broken route and link fixes

- Logo led to the public home page; now `/tutor/dashboard` (tutor portal only).
- `/tutor/performance*` highlighted Reviews & Ratings; now highlights Student Performance.
- Added `app/tutor/loading.tsx` and `error.tsx` (segment loading and error boundary with retry).
- No other broken link or 404 was found: the real-backend suite followed every `/tutor…` link on six main pages and all sidebar links (all resolve; all sidebar links are client-side navigation, no full reload; Back/Forward work).
- Not fixed: no breadcrumbs on deep pages (not requested as a fix; noted).

## 3. Before / after timing for every route

Calls and statements are *local*, counted from the PostgreSQL statement log. "Modeled production" = 0.40 s + 0.75 s × the statements on the route's critical path; it is **not a measurement**. Local usable time is the wall time on this machine with no network latency and did not change materially.

| Route | API calls before → after | DB statements before → after | Local usable (ms) before → after | Modeled production (s) before → after | JS gz KB before → after |
|---|---|---|---|---|---|
| `/tutor/profile/edit` | 9 → 9 | 38 → 37 | 353 → 537 | 7.9 → 6.4 | 213 → 210 |
| `/tutor/courses/new` | 5 → 5 | 20 → 20 | 252 → 389 | 4.9 → 4.9 | 206 → 203 |
| `/tutor/assignments/new` | 4 → 4 | 22 → 19 | 206 → 373 | 7.2 → 4.9 | 200 → 197 |
| `/tutor/assignments/pending` | 42 → 13 | 362 → 51 | 420 → 490 | 31.1 → 4.2 (over 15 s timeout) | 207 → 204 |
| `/tutor/settings` | 4 → 4 | 15 → 16 | 252 → 334 | 4.2 → 4.2 | 212 → 209 |
| `/tutor/settings/notifications` | 5 → 5 | 17 → 17 | 205 → 424 | 4.2 → 4.2 | 212 → 209 |
| `/tutor/settings/security` | 4 → 4 | 15 → 15 | 239 → 391 | 4.2 → 4.2 | 212 → 209 |
| `/tutor/classes/calendar` | 5 → 5 | 32 → 30 | 240 → 439 | 5.7 → 5.7 | 208 → 205 |
| `/tutor/classes/create` | 4 → 4 | 23 → 21 | 235 → 373 | 7.9 → 5.7 | 204 → 201 |
| `/tutor/classes/history` | 6 → 6 | 39 → 33 | 285 → 385 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/classes/upcoming` | 6 → 6 | 37 → 36 | 282 → 333 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/availability` | 4 → 4 | 24 → 26 | 286 → 320 | 5.7 → 5.7 | 211 → 208 |
| `/tutor/performance` | 39 → 10 | 299 → 51 | 404 → 420 | 31.1 → 7.9 (over 15 s timeout) | 218 → 215 |
| `/tutor/performance/courses` | 38 → 9 | 285 → 42 | 498 → 602 | 31.1 → 7.9 (over 15 s timeout) | 218 → 215 |
| `/tutor/performance/trends` | 38 → 9 | 282 → 44 | 342 → 371 | 31.1 → 7.9 (over 15 s timeout) | 218 → 215 |
| `/tutor/evaluations` | 42 → 13 | 357 → 49 | 370 → 390 | 31.1 → 4.2 (over 15 s timeout) | 206 → 203 |
| `/tutor/earnings` | 3 → 3 | 14 → 13 | 202 → 369 | 4.2 → 4.2 | 197 → 194 |
| `/tutor/notifications` | 4 → 4 | 23 → 23 | 239 → 385 | 4.2 → 4.2 | 212 → 209 |
| `/tutor/courses` | 15 → 15 | 98 → 81 | 357 → 473 | 10.2 → 7.9 | 211 → 208 |
| `/tutor/students` | 38 → 9 | 309 → 63 | 504 → 551 | 31.1 → 13.2 (over 15 s timeout) | 203 → 200 |
| `/tutor/assignments` | 45 → 16 | 382 → 70 | 487 → 500 | 31.1 → 7.9 (over 15 s timeout) | 210 → 207 |
| `/tutor/classes` | 6 → 6 | 41 → 36 | 306 → 256 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/classes?tab=upcoming` | 6 → 6 | 42 → 36 | 286 → 250 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/classes?tab=completed` | 6 → 6 | 37 → 35 | 264 → 287 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/classes?tab=cancelled` | 6 → 6 | 37 → 33 | 274 → 223 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/profile` | 5 → 5 | 37 → 34 | 283 → 288 | 10.2 → 7.9 | 203 → 200 |
| `/tutor/courses/:id` | 9 → 9 | 112 → 48 | 339 → 323 | 21.4 → 12.4 (over 15 s timeout) | 204 → 201 |
| `/tutor/courses/:id/curriculum` | 8 → 8 | 89 → 46 | 341 → 339 | 21.4 → 8.7 (over 15 s timeout) | 206 → 203 |
| `/tutor/courses/:id/preview` | 9 → 8 | 95 → 37 | 320 → 289 | 25.9 → 7.9 (over 15 s timeout) | 204 → 201 |
| `/tutor/students/:id` | 38 → 9 | 339 → 61 | 405 → 320 | 37.9 → 10.9 (over 15 s timeout) | 204 → 201 |
| `/tutor/classes?tab=today` | 6 → 6 | 42 → 35 | 270 → 284 | 9.4 → 6.4 | 206 → 203 |
| `/tutor/assignments/:id` | 6 → 6 | 45 → 30 | 235 → 238 | 10.2 → 5.7 | 207 → 204 |
| `/tutor/reviews` | 5 → 5 | 19 → 19 | 204 → 274 | 4.2 → 4.2 | 212 → 209 |
| `/tutor/dashboard` | 41 → 12 | 338 → 88 | 419 → 319 | 31.1 → 13.2 (over 15 s timeout) | 209 → 206 |
| `/tutor/live-classes` | 5 → 5 | 35 → 28 | 238 → 238 | 9.4 → 6.4 | 202 → 199 |
| `/tutor/progress` | 4 → 4 | 35 → 31 | 250 → 201 | 16.1 → 13.2 (over 15 s timeout) | 197 → 194 |
| `/tutor/messages` | 5 → 5 | 29 → 26 | 234 → 238 | 10.2 → 7.9 | 208 → 205 |

## 4. Bundle size comparison

Gzip JavaScript per route (all JS requested on a hard load): average **207.5 KB → 204.5 KB**, range 197–218 KB → 194–215 KB. Effectively unchanged; the bundle was not a bottleneck and no dependency was added. `/tutor/earnings` and `/tutor/progress` are the lightest (≈ 194 KB).

## 5. Expertise results

- Saving N subjects was N sequential `POST`s (≈ 12 statements each, ≈ 9 s modeled each); now **one** `POST /tutors/me/expertise/batch` with per-item results (partial failure reported by subject name, nothing shown as saved before the API answers). Single add: 12 → 10 statements.
- Subjects, pathways and levels are cached client-side for 10 minutes (public lists only); `/tutors/me/expertise` list unchanged (3 statements).
- Verified: unit tests (5 new), real-backend UI spec `tutor-expertise-real` 5/5 (including duplicate refusal and course-link refusal by the API).
- Still slow in production by the model: the options-for-a-subject call is 10 statements (≈ 7.9 s modeled).

## 6. Course results

- Create draft (2 modules × 2 lessons): 18 → 13 statements, and now constant as the curriculum grows (previously one INSERT per outcome, module, lesson and block).
- `GET /courses/:id` 13 → 3; `/courses/:id/versions` 17 → 5; `/courses/:id/content` 28 → 11; review-status 7 → 4; My Courses list 13 → 10 and no per-course requests (verified by `course-create-real`).
- Submit for approval 11 → 8 statements (the seeded draft is correctly refused with 400 because its lessons have no content; not a defect).
- Still the slowest course pages by the model: `/tutor/courses/:id` 12.4 s (analytics 16 statements), curriculum 8.7 s.

## 7. Assignment results

- `GET /assignments` 34 → 3; one new `GET /tutors/me/assignments/submissions` replaces up to 31 per-assignment requests (equivalence verified: 15 = 15 submissions, other tutors 0).
- Wizard: student search debounced to 300 ms (7 keystrokes → 1 request, verified in a real browser); eligible students 6 → 3 statements (9 → 6 with search).
- Create 10 → 9, publish 9 → 6, submissions list 10 → 4, detail 8 → 5, overview 10 → 7, options 9 → 6.
- `/tutor/assignments` hard load: 45 calls / 382 statements → 16 / 70. CLS 0.54 → 0 (lower sections no longer jump).
- Create-then-publish is still two sequential requests (≈ 15 s modeled end to end before, ≈ 12 s after); not auto-retried, and a failure between them leaves a DRAFT, as before.
- Evaluation POST: **NOT TESTED**.

## 8. API latency comparison

Local, warm, 3–5 samples per endpoint (`endpoints-tutor-after3-local.json`): p50 14–107 ms, p95 ≤ 119 ms across 38 tutor endpoints; no 4xx/5xx. Baseline local latencies were similar because DB time is milliseconds, which is why the useful comparison is statements (section 9). **Production p50/p95: NOT TESTED / BLOCKED**; the model puts single endpoints at 1.2–13 s.

## 9. Database query comparison

See `OPTIMIZATION-RESULTS` §3.2–3.3. Largest reductions: tutor-wide assignments 34 → 3; student detail analytics 50 → 14; course content 28 → 11; course versions 17 → 5; dashboard hard load 338 → 88 statements; `/tutor/students` 309 → 63. Largest remaining: `/analytics/tutors/me/students` 17, `/analytics/tutors/me/courses/:id` 16, `/analytics/tutors/me/students/:id` 14. No indexes were created; the 11 foreign-key indexes from PERF-002 are still only proposed, because statement execution is not the bottleneck.

## 10. CLS / LCP / INP (local, Edge)

CLS max **0.02** (was 0.54 on `/tutor/assignments`, intermittently 0.21 on `/tutor/courses`); LCP max 340 ms; slowest of 30 sidebar interactions 32 ms; URL change on sidebar click 50–131 ms. All pass the targets **locally**. Field/production values: NOT TESTED. CLS fixes: deferred lower sections on `/tutor/assignments`, reserved services placeholder height, `scrollbar-gutter: stable`.

## 11. Vercel and database region findings

- Browser → Vercel `bom1` → rewrite to the API project → function in **`iad1`** → Supabase pooler **Tokyo** (`ap-northeast-1`, port 6543, `pgbouncer=true`). The DB region was read from the local environment file and is assumed equal to production (dashboard access BLOCKED).
- Fit from public endpoints: ≈ 0.40 s + ≈ 0.75 s per statement. A statement should cost 0.2–0.4 s at that distance, so there is likely more than one round trip per statement (hypothesis; needs Vercel function logs and pooler metrics).
- **Recommendation, not applied:** set the API function region to `hnd1` (Tokyo). Not changed because the impact (cold starts, other regional dependencies, the extra hop from the web project) is not yet understood. Details in REGION-AUDIT.

## 12. Security regression results

16 checks, all PASS except two that cannot be completed without production (production throttle value NOT VERIFIED; production behaviour BLOCKED). Highlights: the new submissions route returns the same data as before to the same tutor, nothing to others, 403 to students, 401 anonymous; course-access rewrite proven equivalent by DB tests; batch expertise keeps per-item authorization; no Cache-Control or private caching added; no guard, role, throttle, cookie or CORS change; timeouts not raised; nothing retried automatically. One regression of mine (stale list after grading) was found by the existing spec and fixed. See SECURITY-RESULTS.

## 13. Playwright route and workflow results

- New real-backend suite `tutor-portal-real.spec.ts`: **7/7 PASS** (every sidebar link, Earnings placeholder, logo, 25+ secondary routes with real content and no JS or API errors, every in-portal link, debounced search, unauthenticated access).
- `tutor-expertise-real` 5/5 and `course-create-real` 5/5 PASS against the changed code.
- Mocked tutor specs: all pass except **5 attributed to drift that predates this change** (`tutor-evaluation:563`, `tutor-reviews:289`, `tutor-account:451/457/463`), by inspection rather than by a HEAD run.
- API: 107 suites / 618 tests pass on a fresh database; web Vitest 414 pass / 2 skipped; both `tsc` clean.
- NOT TESTED: production/preview, field vitals, evaluation POST, mobile in the new suite, load.
- The `refresh` limit (20/min) means more than ≈ 20 hard page loads a minute produces "We could not check your session". Real users will not hit it; automated suites must pace themselves.

## 14. Remaining blockers and required user actions

1. **Approve or decline** moving the API project's function region to `hnd1`, after confirming the Supabase and Vercel regions in the dashboards. This is the biggest remaining lever (≈ 13 s worst route, modeled).
2. **Review and approve** the uncommitted change set, then tell me whether to commit and push. Do not deploy before reviewing the new route (`/tutors/me/assignments/submissions`) and batch route (`/tutors/me/expertise/batch`), which are additive and need no migration.
3. Decide whether to **redesign the analytics endpoints** (`/analytics/tutors/me/students`, `/courses/:id`, `/students/:id`: 14–17 statements each, they form the critical path of the dashboard, students, progress and course-detail pages). I did not do it: it is a rewrite of analytics, outside "no unrelated refactors".
4. Provide production access to Vercel function logs and Supabase pooler metrics (or approve a read-only measurement run) if production numbers are wanted; none was taken.
5. Confirm the production `THROTTLE_LIMIT` (the code default is 60/min per instance, in memory).
6. The FK index proposal and any other migration still need a separate approval; **no migration is required by this change set**. Per my notes, an earlier live-release step (migration 0031) was still open before this sprint; I did not touch or re-check it.
7. Optional: fix the 5 drifted mocked specs; add a Phase-3 production smoke run after any region change.

## 15. Explicit confirmation

- **No commit, push, deployment or production migration occurred** in this sprint.
- No production database, Vercel project or Supabase project was read or changed; no production credential was used; no account was created on a hosted service.
- All tests ran against a throwaway local PostgreSQL. I did not run `git add`, `reset`, `stash`, `clean` or any destructive git command; regenerated tracked screenshots were restored by exact path. `SMTP-CONFIG-TEMPLATE.txt` is untouched and untracked.
- Uncommitted: 38 modified tracked files, the new route/spec files, six audit docs plus these four results docs, and the evidence folder.
