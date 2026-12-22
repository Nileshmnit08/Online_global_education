# EDU-PAR-PERF-001 — Parent Dashboard Production Performance Recovery: Completion Report

Date: 2026-12-21 · Branch `main` · HEAD `82aa49a` (production API/web built from it) · Hotfix: **uncommitted, awaiting approval**

## 1. Outcome in one paragraph

The parent dashboard is slow, and at times fails, because of **infrastructure, not a code loop**. The API runs on Vercel in
**Washington (iad1)**, but the database is a Supabase pooler in **Tokyo** (≈150–165 ms per round trip). Prisma in
`pgbouncer=true` mode wraps every query in ≈5 round trips, and `connection_limit=1` lines up each request's queries on a single
connection. When a queued query waits more than 10 s, Prisma raises P2024 and the API returns **503 DATABASE_UNAVAILABLE**.
EDU-PAR-004 (`a96d22d`) made this visible: a child with real data is now linked, so the dashboard runs its full pipeline, and
it added two heavier requests. But it is not the root cause, and rolling it back would not make the dashboard endpoint fast. A
small, safe code hotfix (`sections`) roughly halves the dashboard endpoint's database work. **A full recovery needs two
owner-side configuration changes** (§7). Neither of them is a code change, a migration or a data change.

## 2. Inspection (step 1)

| Item | Finding |
|---|---|
| HEAD / git status | `82aa49a` (pushed). Unrelated uncommitted work preserved untouched: the `accounts.tsx` work, deleted `admin-web` tutor files, the evidence PNGs and other sprints' API files. |
| Deployment | The new EDU-PAR-004 routes return 401 (deployed) and unknown routes return 404. So the production API is built from `a96d22d`/`82aa49a`. **I have no Vercel dashboard access**, so the exact deployment ID and the Vercel function logs could not be read. Responses carry `x-vercel-id: bom1::iad1::…`: the edge is in Mumbai, the **function in iad1**. |
| Last healthy deployment | Not identifiable without Vercel access. On 2026-12-15/16 (EDU-PERF-004), `/health` measured 1.15–1.5 s and `/courses/catalogue` ≈2.8 s, so the same infrastructure was already slow. |
| Function config | No `vercel.json`: zero-config NestJS, default region iad1. |
| Production DB (read-only `pg_stat_activity`) | 19 of 60 connections, idle, no long-running queries, 0 lock waits. **The database itself is not saturated.** |

## 3. Reproduction and measurement (step 2)

### 3a. Production, unauthenticated (measured from India, 2026-12-21 15:04 IST, n=5): `measurements/perf-public-before.txt`

| Endpoint | min | median | max | Note |
|---|---|---|---|---|
| `/api/v1/health` (1 DB query) | 1131 ms | 3438 ms | 10535 ms | A separate single call returned **503 after 10.5 s** |
| `/api/v1/academic/pathways` | 2278 | 3817 | 9284 | |
| `/api/v1/academic/subjects` | 3047 | 3213 | 10332 | **one 503** |
| `/api/v1/courses/catalogue` | 6872 | 10490 | 11993 | |
| `/api/v1/no-such-route` (no DB) | 324 | 335 | 370 | The platform itself is fast. |

- 6 concurrent `/health` calls: 1.3–6.6 s, each waiting behind the others (consistent with `connection_limit=1`).
- Web document `/parent/dashboard`: 0.36–0.79 s. The web proxy answers an unauthenticated dashboard API call with 401 in 0.35 s.
- Direct from India to the Tokyo pooler: connect 0.87–1.45 s, one query ≈145–165 ms.

### 3b. Production, authenticated: **not measured**

The `PAR004_PARENT_*` / `PAR004_STUDENT_*` environment variables are not set on this machine, and passwords must not be put in
chat. **No authenticated production timing is claimed in this report.**

### 3c. Authenticated reproduction, local production-shaped simulation

Setup:
- A throwaway PostgreSQL with production's schema (0037 absent, `assignments.course_id` drift; schema diff vs live = 0 lines).
- The mirrored parent and student, and the EDU-PAR-004 v2 test data.
- The built API with production's pool parameters (`pgbouncer=true&connection_limit=N`).
- A TCP latency proxy (`measurements/latency-proxy.js`) that adds a fixed delay each way.

"150 ms RTT" approximates iad1↔Tokyo. "Tokyo-like" (≈2 ms RTT) approximates a Tokyo function. **These are simulations, not
production measurements.** The "DB round trips" figure counts client→server packets through the proxy: a relative measure only.

**Full page, before the fix, 150 ms RTT, `connection_limit=1`** (`measure-before-limit1.txt`):
- Nothing renders within 60 s.
- `/parents/me/dashboard` is aborted by the browser's 25 s timeout. Behind it, `/users/me/profile` takes 13.9 s and the unread
  count 13.1 s.
- No infinite loop. Only 4 requests are sent, and **no request is left pending**. The page simply never gets its first answer.

**Per-endpoint, 150 ms RTT, `connection_limit=1`, before the fix:**

| Request | Time | Status | ≈packets |
|---|---|---|---|
| `GET /parents/me/dashboard` (all six sections) | 33–39 s | **503 (P2024)** | ~235 |
| `GET /parents/me/children/assignments` | 18–23 s | **503** | ~137 |
| `GET /analytics/parents/me/children/:id/report-card` | 14.6 s | 200 | ~88 |
| `GET /parents/me/children/:id/academic-record` (PAR-004) | 10.8–15 s | 200 | ~64 |
| `GET /parents/me/children/:id/attendance/monthly` (PAR-004) | 7 s | 200 | ~42 |
| `GET /parents/me/children/classes/summary` | 8–9 s | **500** (migration 0037 missing; see EDU-PAR-004 impact assessment) | ~55 |

**Query log** (`dash-queries.txt`):
- One dashboard call ran **27 SQL statements**.
- Prisma wrapped each one as `BEGIN` / `DEALLOCATE ALL` / parse / bind-execute / `COMMIT` (`pgbouncer=true`).
- They took 22.6 s in total at 150 ms RTT.

### 3d. Request behaviour (all runs)

| Criterion | Result |
|---|---|
| Infinite loops | **None.** Request counts are flat after load (45 s idle watch: +1, which is the single React Query retry below). |
| Unjustified repeated calls | `classes/summary` is sent twice: React Query retries a 5xx once. The cause is the 500 from missing migration 0037, not the page. |
| Persistent pending requests | **0** in every run. |
| Polling | None on the parent dashboard. |

## 4. Root cause (step 3)

1. **Region mismatch (main cause).** Function in iad1, database in Tokyo: ≈150–165 ms per round trip.
2. **`pgbouncer=true`.** This setting is required by Supabase's transaction pooler (port 6543 does not support prepared
   statements), so it must stay. It costs ≈5 round trips per query, ≈0.8 s per statement from iad1.
3. **`connection_limit=1`.** All queries of all concurrent requests on one function instance share one connection. Past
   10 s in the queue, Prisma raises P2024, which the API maps to **503**.
4. **Contributor, `a96d22d` (EDU-PAR-004).** Linking a child with data activated the full dashboard pipeline, and the
   page gained two requests (monthly attendance, academic record). The dashboard summary endpoint also built four sections
   the page never reads (attendance, assignments, results, progress), each with its own separate endpoint.
5. **Separate, pre-existing.** `classes/summary` returns 500 because migration 0037 is missing on production (EDU-PAR-004,
   owner's Option 2). It is retried once. It does not block the rest of the page.

Ruled out:
- frontend loops or re-render storms;
- database saturation or locks;
- the web tier (fast);
- removed or broken security checks.

## 5. Hotfix (step 4): uncommitted, awaiting approval

**What:** an optional `sections` query parameter on `GET /parents/me/dashboard`. The web dashboard asks only for
`overview,upcoming`, the two sections it displays. Without the parameter, all six sections are built exactly as before
(backward compatible). Sections that were not requested come back as `null`.

| File | Change |
|---|---|
| `services/api/src/modules/parents/dto/parents.dto.ts` | `sections?: string`: `@IsOptional @IsString @MaxLength(80) @Matches(^(overview\|attendance\|assignments\|results\|progress\|upcoming)(,…)*$)`. Anything else gets **400**. |
| `services/api/src/modules/parents/monitoring/parent-monitoring.service.ts` | `DASHBOARD_SECTIONS`. Each section is built only when requested. The student timezone is read only when `upcoming` is requested. `sections` is kept out of the provider filter. |
| `services/api/src/modules/parents/tests/parent-monitoring.service.spec.ts` | New test: a subset builds only the requested sections, an unshared requested section is still RESTRICTED, and a foreign parent is still refused. |
| `apps/web/src/lib/parentDashboard.ts` | `DASHBOARD_PAGE_SECTIONS = 'overview,upcoming'` |
| `apps/web/src/app/parent/dashboard/page.tsx` | The dashboard request carries `?sections=overview,upcoming`. |
| `apps/web/e2e/parent-dashboard.spec.ts` | The URL assertion now expects the `sections` parameter, and every dashboard call must carry it. |

The family-centred layout, the cards and the navigation are unchanged.

**Tried and rejected: parallel database reads.** Running the dashboard's independent reads with `Promise.all` was
measured:
- At `connection_limit=1` it made things **worse**: the two-section dashboard went from 200 in 28.6 s to **503 in 20.7 s**,
  because parallel queries waiting on one connection hit the 10 s pool timeout sooner.
- At `connection_limit=5` it helped (10.3 s vs 16.7 s).

Because production currently runs with limit 1, this change was **reverted** and is not part of the hotfix. It could be
reconsidered after the connection limit is raised.

## 6. Before and after measurements (simulation; see §3c for caveats)

### Dashboard endpoint, 150 ms RTT (iad1↔Tokyo-like)

| Config | Before: full dashboard | After: `sections=overview,upcoming` |
|---|---|---|
| `connection_limit=1` (production today) | **503** in 33.2 s (~201 packets) | **200** in 28.2 s (~171 packets) |
| `connection_limit=5` | 200 in 19.7 s (~263 packets) | 200 in 16.7 s (~139 packets) |

### Dashboard endpoint, Tokyo-like (≈2 ms RTT), `connection_limit=5`, n=3

| Before (full) | After (`sections`) |
|---|---|
| 2.4–2.5 s (~254 packets) | 2.2–2.3 s (~134 packets) |

### Full page: time until every section is ready (`measure-*.txt`)

| Config | Composition visible | All sections | Requests | Pending at end |
|---|---|---|---|---|
| Before fix, 150 ms RTT, limit 1 | not within 60 s | not within 60 s | 4 | 0 |
| After fix, 150 ms RTT, limit 1 | not within 60 s | not within 60 s (dashboard still > 25 s browser timeout) | 4 | 0 |
| After fix, 150 ms RTT, limit 5 | 18.9 s | 33.7 s | 11 | 0 |
| After fix, Tokyo-like, limit 1 | 9.3 s | 18.0 s | 11 | 0 |
| **After fix, Tokyo-like, limit 5** | **2.0–2.5 s** | **3.0–3.5 s** | 11 | 0 |

**Final run** (`measure-final-tokyo-limit5.txt`), Tokyo-like, limit 5, request durations:

| Request | Duration | Status |
|---|---|---|
| `refresh` | 155 ms | 200 |
| `profile` | 162 ms | 200 |
| `dashboard?sections=overview,upcoming` | 1334 ms | 200 |
| `unread-count` | 140 ms | 200 |
| `notifications` | 155 ms | 200 |
| `monthly attendance` | 836 ms | 200 |
| `report card` | 863 ms | 200 |
| `academic record` | 1265 ms | 200 |
| `assignments` | 1312 ms | 200 |
| `classes summary` | 693 ms, then retry 635 ms | 500 ×2 (0037) |

**Honest reading:**
- The code hotfix alone turns the dashboard endpoint's 503 into a 200 and roughly halves its database work, but **at
  production's current latency and pool size the page still does not load** (28 s > 25 s client timeout).
- The page meets the brief's targets only with the configuration changes in §7.
- The dashboard API p95 target of < 1 s is **not met** even then: ≈1.3 s in the best simulated configuration. Meeting it would
  need further query reduction: fewer statements per section, or batching the five role-profile reads. That is a separate
  sprint.

## 7. Recovery actions for the owner (no access from this session)

1. **Vercel → API project → Settings → Functions → Function Region: Tokyo `hnd1`** (same region as the Supabase pooler).
   This is the largest single improvement in the simulation.
2. **Vercel → API project → Environment Variables → `DATABASE_URL`: change `connection_limit=1` to `connection_limit=5`.**
   Keep `pgbouncer=true`. Redeploy the API.
   - Supabase pooler headroom observed: 19 of 60 connections in use.
   - Watch the pooler's client-connection count for a day after the change, because each warm function instance may now
     hold up to 5 connections.
3. Decide on migration 0037 (EDU-PAR-004 impact assessment). It removes the `classes/summary` 500 and its retry.
4. To measure authenticated production timings, set `PAR004_PARENT_EMAIL/PASSWORD` and `PAR004_STUDENT_EMAIL/PASSWORD` on
   this machine (never in chat).

These are configuration changes, not code, migration or data changes. They can be undone by restoring the previous values.

## 8. Rollback decision

**Rollback of `a96d22d`/`82aa49a` is not recommended.**
- It would remove the EDU-PAR-004 parent features.
- It would not fix the cause: the dashboard summary endpoint predates `a96d22d` and fails the same way at limit 1 with a
  linked child.
- No deployment is known to have been healthy for an authenticated parent with a linked child under the current
  infrastructure.

Rollback of the proposed hotfix, if ever needed:
- Revert its single commit.
- The API change is backward compatible (no `sections` = old behaviour), so the web and the API can be rolled back in either
  order.

## 9. Tests

| Suite | Result |
|---|---|
| API `tsc --noEmit` | pass |
| API jest `src/modules/parents` | 5 suites passed, 19 tests passed, 22 skipped (DB integration suites skip without a test DB, as before) |
| Web `tsc --noEmit` | pass |
| Web vitest | 61 files passed (1 skipped); 583 tests passed (2 skipped) |
| Playwright `e2e/parent-dashboard.spec.ts` (mocked API) | **47 passed, 1 skipped** |
| Playwright `e2e/parent-live-data.spec.ts` against the local production-shaped stack (Tokyo-like, limit 5) | **16 passed**. Tests 08 and 21 excluded: both fail only because 0037 is missing (`Tutors: Could not load`), the same as before this sprint and as documented in EDU-PAR-004. |

The mocked suite covers:
- parents with no child, one child and several children;
- every card interaction (mouse, keyboard, touch);
- notifications navigation;
- child profile and settings links;
- the fees and messaging explanation views;
- desktop, tablet and mobile widths (360, 390, 820 and 1440 px) with no sideways scroll;
- no page errors.

The live spec covers:
- sign-in;
- the composition;
- attendance, results and feedback;
- notifications read/unread persistence;
- guardian authorisation (tests 18 and 19);
- UI and database consistency.

**Console and network:**
- `classes/summary` 500 ×2 (0037).
- One 404 for `/favicon.ico`. It predates this sprint (the web app has no favicon); harmless.
- No other errors.

Tracked PNGs: all 500 were backed up before Playwright and hash-checked afterwards. **0 changed.**

## 10. Security review

- **Guardian checks unchanged.** `requireActiveGuardian` and `validateAcademicContext` run before any section is built,
  whatever `sections` says. A requested section the link does not share still returns `RESTRICTED` (unit-tested). A foreign
  parent is still refused with 403 (unit test, and live test 19).
- **Input validation.** `sections` is checked against a closed list by regex, with a maximum length of 80. Invalid input gets
  400 from the global validation pipe. It never reaches SQL and is not interpolated anywhere.
- **No data exposure.** A caller can only ask for less data, never more.
- No security check was removed or bypassed.
- No migration.
- No production data written in this sprint (production access was read-only: `pg_stat_activity` and public endpoint timings).
- No credentials were changed or printed.

## 11. Not done / limits

- Authenticated production measurements (credentials not available as environment variables).
- Vercel deployment ID and function logs (no Vercel access).
- The hotfix is **not committed, pushed or deployed**. It awaits approval.
- The p95 < 1 s target for the dashboard API is not met in any simulated configuration (best ≈1.3 s). This needs a follow-up.

## 12. Evidence files

- `measurements/perf-public-before.txt`: production public endpoint timings
- `measurements/measure-*.txt`: full-page runs (before, after, and each configuration)
- `measurements/dash-queries.txt`: Prisma statement log for one dashboard call
- `measurements/latency-proxy.js`, `endpoint-cost.js`, `measure-dashboard.js`: the harness (credentials read from a local,
  uncopied file)
