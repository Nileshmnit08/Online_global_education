# EDU-PERF-004 — Optimization Results

Status: **local fixes complete and verified; nothing committed, pushed, deployed or migrated.** All figures marked *local* were measured on a throwaway PostgreSQL on this machine (no network latency). Figures marked *modeled* apply the production model from [REGION-AUDIT](EDU-PERF-004-REGION-AUDIT.md) (≈ 0.40 s + ≈ 0.75 s per sequential DB statement) to measured statement counts. **No production latency was measured** (Vercel and Supabase dashboards: BLOCKED; no production credentials were used).

Raw evidence: docs/evidence/EDU-PERF-004/ (JSON per run, labels *baseline*, *after1*, *after2*, *after3*).

## 1. What was wrong (root causes, confirmed)

| # | Cause | Evidence |
|---|---|---|
| 1 | **Request fan-out.** The dashboard issued 41 API calls (338 SQL statements) on a hard load; `/tutor/assignments` 45 calls / 382 statements; `/tutor/students` 38 / 309. Most were one request per assignment, per course or per student. | baseline route audit |
| 2 | **Sequential round trips against a distant database.** Browser → Vercel Mumbai → API function in Washington DC → Supabase pooler in Tokyo. Each sequential statement costs ≈ 0.75 s, so an endpoint of 18+ statements breaches the client's 15 s timeout. | REGION-AUDIT |
| 3 | **Per-item queries inside endpoints** (course access resolved with 4 statements per call, per-assignment loops, per-lesson loops, 7 separate class counts, `BEGIN/COMMIT` around read-only profile reads, one INSERT per module/lesson/outcome on course create). | API-AUDIT, DATABASE-AUDIT |
| 4 | **Expertise save = N sequential POSTs**; student search fired on every keystroke. | FRONTEND-AUDIT |
| 5 | **Layout shifts**: sections that load independently grew from a 128 px placeholder to full tables and pushed the content below them down (CLS 0.54 on `/tutor/assignments`, 0.21 intermittently on `/tutor/courses`). | vitals run |
| 6 | Logo left the portal; `/tutor/performance*` highlighted the wrong sidebar item; no `loading.tsx`/`error.tsx` for the tutor segment. | NAVIGATION-AUDIT |

Not a cause: DB execution time (milliseconds per statement) and JS bundle size (≈ 195–218 KB gzip per route, unchanged). Local timings therefore did **not** improve, and are not claimed to; the gain is in calls and statements, which is what the remote path multiplies.

## 2. Changes made (all uncommitted)

**API (`services/api`)**
- `tutorCourseIds`: 4 statements → 1 (single CTE with the same three UNIONed sources and conditions).
- New `GET /tutors/me/assignments/submissions` (own assignments only; non-admins filtered to courses they teach; DRAFT/CANCELLED excluded). Replaces up to 31 requests.
- `getCourseCatalogueItem`: one raw statement (was a Prisma include chain); `getCourseContentTree`: lessons/blocks/links in 3 batched queries; `getTutorStudentDetail` reads the source data once (50 → 14 statements).
- `POST /tutors/me/expertise/batch` (1–30 items, each succeeds or fails independently, same validation and authorization as the single route).
- `createDraft` course create: `createMany` / `createManyAndReturn` (statement count no longer grows with draft size). Assignment target and enrolment checks batched. Class summary 7 counts → `groupBy` + 2. Tutor profile read: `Promise.all` instead of `$transaction`.

**Web (`apps/web`)**
- Dashboard, students, reviews and evaluation screens use the single submissions request; expertise dialog saves with one batch request (per-item errors shown by name; nothing marked saved before the API answers).
- Wizard student search debounced (300 ms). Catalogue lists (subjects, pathways, levels, countries) cached client-side for 10 minutes — **public lists only**; all user data keys remain `[user.id, path]`.
- Logo → `/tutor/dashboard`; `/tutor/performance*` highlights Student Performance; `app/tutor/loading.tsx` and `error.tsx` added.
- CLS: `/tutor/assignments` keeps its lower sections out of the layout until the upper ones have settled (same queries, so no extra request); `scrollbar-gutter: stable`; the Teaching-services placeholder reserves its loaded height.
- A regression I introduced and fixed during verification: grading or returning a submission refreshed only `/assignments*` queries, so the new tutor-wide list stayed stale and the evaluation page said the evaluation did not exist. `hooks/evaluation.ts` now invalidates it too (caught by `tutor-evaluation.spec.ts`).

## 3. Before → after

### 3.1 Per route (*local* calls and statements; *modeled* production seconds)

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


Summary: routes over the 15 s client timeout (modeled): **13 → 0**. Worst modeled route: **37.9 s → 13.2 s**. Total API calls over the 37 audited routes: **525 → 263**; total statements: **4065 → 1380**. Largest route: 45 calls / 382 statements before; the largest now is 16 calls (`/tutor/assignments`) and 88 statements (`/tutor/dashboard`). Local usable time (max / mean): 504 / 306 ms → 602 / 357 ms — **not improved** (no network in the path, DB time is milliseconds, so the difference is run-to-run noise on a sub-second scale). JS size per route unchanged.

**The production targets are NOT met.** Modeled production still ranges ≈ 4–13 s per hard load. The remaining critical paths are `/analytics/tutors/me/students` (17 statements), `/analytics/tutors/me/courses/:id` (16), `/analytics/tutors/me/students/:id` (14), `/courses/:id/content` (11). They are chains of data loads for analytics, not loops, and need a redesign that I did not do under "no unrelated refactors". The dominant lever is the region move below.

### 3.2 Endpoints (*local* statements, same data)

| Endpoint | Baseline | After |
|---|---:|---:|
| `GET /assignments` (tutor-wide) | 34 | 3 |
| `GET /analytics/tutors/me/students/:id` | 50 | 14 |
| `GET /courses/:id/content` | 28 | 11 |
| `GET /courses/:id` | 13 | 3 |
| `GET /courses/:id/versions` | 17 | 5 |
| `GET /tutors/me/courses` | 13 | 10 |
| `GET /tutors/me/students` | 12 | 9 |
| `GET /tutors/me/classes/summary` | 12 | 8 |
| `GET /tutors/me/profile` | 10 | 8 |
| `GET /analytics/tutors/me/course-learners` | 6 | 3 |
| `GET /tutors/me/assignments/overview` | 10 | 7 |
| `GET /tutors/me/assignments/options` | 9 | 6 |
| `GET /analytics/tutors/me/students` | 21 | 17 |
| `GET /analytics/tutors/me/courses/:id` | 17 | 16 |

### 3.3 Workflows (*local* statements)

| Workflow | Baseline | After |
|---|---:|---:|
| Expertise add (one) | 12 | 10 |
| Expertise save of N subjects | N requests × 12 | **1 request** (`/expertise/batch`) |
| Course create, 2 modules × 2 lessons | 18 | 13, and no longer grows with size |
| Course review-status | 7 | 4 |
| Assignment create (5 targets) | 10 | 9 |
| Assignment publish | 9 | 6 |
| Eligible students (no search) | 6 | 3 |
| Eligible students (search) | 9 | 6 |
| Assignment detail | 8 | 5 |
| Submissions list | 10 | 4 |
| Course submit for approval | 11 | 8 (returns 400 for the seeded draft in all three runs: its lessons have no content, which is the intended validation) |

Counts vary by ±2 between runs for a few warm/cold-cache endpoints (e.g. expertise options 7 vs 10); the table is the last run (`workflows-after3-local.json`).

## 4. Core Web Vitals (*local*, Edge, hard loads of the 11 enabled sidebar routes)

| Metric | Target | Result |
|---|---|---|
| CLS | < 0.1 | max **0.02** after fixes (before: 0.54 on `/tutor/assignments`, intermittent 0.21 on `/tutor/courses`); PASS locally |
| LCP | < 2.5 s | max 340 ms (before: 336 ms in the baseline audit; unchanged); PASS locally, production NOT TESTED |
| INP | < 200 ms | 30 sidebar interactions, slowest event 32 ms (Event Timing, local); PASS locally, field INP NOT TESTED |
| Client-side navigation | < 1 s | URL changes in 50–131 ms; content visible 116–1066 ms locally (`e2e-route-timings.json`); PASS for URL change, content time is local-only |
| Button feedback | < 100 ms | 32 ms slowest interaction; PASS locally |
| API p50 / p95 | < 200 / < 500 ms | local warm p50 14–107 ms, p95 ≤ 119 ms; **production NOT TESTED** and modeled to be far above target |
| DB common query | < 100 ms | all statements are milliseconds locally; production NOT TESTED |
| Search | < 300 ms | debounce is 300 ms plus one request; local response < 100 ms; production NOT TESTED |

Evidence: `vitals-after3-local.json`, `endpoints-tutor-after3-local.json`, `e2e-route-timings.json`.

## 5. Region and database (no change made)

- Recommended, **not applied, needs your approval**: move the API project's function region from `iad1` to `hnd1` (Tokyo, next to the Supabase pooler). At ≈ 0.75 s per statement the current path costs ≈ 13 s for the worst route; this is the single largest lever. Impact (cold starts, other dependencies, the web rewrite's own hop) is in REGION-AUDIT.
- The 11 foreign-key indexes from PERF-002 remain **proposed only** (`docs/evidence/EDU-PERF-002/0036_perf002_foreign_key_indexes.PROPOSED.sql` and `.ROLLBACK.sql`). They were not applied and are not in `infra/database/migrations`. DB execution time is not the bottleneck, so I do not recommend them as part of this sprint.

## 6. Not done / limits

- `POST /assignments/submissions/:id/evaluate` statement count: **NOT TESTED**.
- No production, Vercel or Supabase measurement of any kind: **BLOCKED**.
- Remaining analytics chains (section 3.1): **not fixed**.
- Rate limiting in production: the `refresh` route allows 20 calls/minute per client. Every hard page load calls it, so more than ~20 hard loads a minute shows "We could not check your session". The real-backend suite had to pace itself for this. Whether the production `THROTTLE_LIMIT` differs from the default of 60/min is **unverified**. Not changed (it is a brute-force guard).
