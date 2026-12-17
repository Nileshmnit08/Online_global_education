# EDU-TUTORS-PERF-001 — Baseline: `/admin/tutors`

Status: baseline measured before any code change in this sprint. All figures below were measured; nothing is estimated unless it is labelled **modeled**.

## 1. Pre-flight

| Item | Result |
|---|---|
| `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` | **Missing** from the repo, so it could not be followed or cited |
| `docs/engineering/EDU-ENGINEERING-QA-002.md` | **Missing** from the repo |
| `CLAUDE.md` | Not present |
| Working tree | Already had uncommitted work from earlier sprints (ADMIN-USERS-002, admin-web deletions, evidence PNGs). None of it was reverted or overwritten. |
| Deployment URL (`…-git-main-team-alpha-0a2d.vercel.app/admin/tutors`) | **BLOCKED.** It redirects (302) to Vercel SSO, so it cannot be measured without a Vercel login. |
| Production admin credentials | **BLOCKED.** None were available. Per project rules, no account was created on live Supabase. |

## 2. Measurement environments

There are three environments. Every number in this document is labelled with one of them.

1. **Production, public (unauthenticated).** These requests need no login.
   - The web shell is `/admin/tutors` and returns HTML with no data.
   - The API endpoints measured were a 404 route (0 DB statements) and `/health` (1 DB statement).
   - Measured from this machine (India) on 2026-12-17.
2. **Local lab.**
   - Production builds of `apps/web` (port 3001) and `services/api` (port 3000).
   - A disposable embedded PostgreSQL 17 instance (port 55432) with all 35 migrations applied.
   - Synthetic data:
     - 2,036 tutors (1,900 with profiles), 300 courses, 8,000 students, 30,000 enrolments.
     - 19,000 live classes, plus qualifications, languages and documents.
   - `connection_limit=1`, the same as the project `DATABASE_URL`.
   - A throwaway admin, `perf-admin@example.test`, exists on that disposable DB only.
3. **Simulated production.** This is the local lab with a TCP latency proxy between the API and Postgres.
   - Setting: 370 ms each way.
   - Calibrated to 766–770 ms per DB round trip. This matches production's measured ≈0.77 s per statement (see §3).

Production topology, from response headers and config:
- Browser → Vercel edge **bom1** → web function **iad1** → API function **iad1** → Supabase pooler **ap-northeast-1 (Tokyo)**.
- Every DB statement crosses the Pacific.

## 3. Production calibration (public, measured)

| Request | Median | Notes |
|---|---|---|
| API 404 (no DB) | 276 ms | Fixed cost of reaching the API function |
| `/health` (1 DB statement) | 1,019–1,052 ms | So **one DB statement ≈ 0.77 s** in production |
| Web `/admin/tutors` shell | TTFB 295 ms | `x-vercel-id bom1::iad1`, cache MISS. The route is dynamic because the root layout reads the locale. |
| Shell JS | 13 scripts, 843,094 B decoded | |

## 4. API / DB baseline

### 4.1 Statements per request

Measured from the Postgres statement log. Each count includes the 1 auth/session statement that every authenticated request runs.

| Request used by the page | DB statements |
|---|---|
| `GET /admin/oversight/tutors` (list) | 6 |
| `GET /admin/tutors/summary` | 3 |
| `GET /admin/oversight/tutors/:userId` (profile) | 8 |
| `GET /admin/tutors/:id/performance` (profile panel) | 8 |
| `GET /admin/tutors/:id/review` (profile panel) | 9 |
| `POST /identity/refresh` (shell, on hard load) | ≈6 |

### 4.2 Local lab latency (ms)

Direct DB connection, 20+ samples each.

| Request | p50 | p95 |
|---|---|---|
| list page 1 | 32.4 | 39.9 |
| list page 50 | 32.1 | 42.1 |
| list search | 60.6 | 82.0 |
| list status=SUSPENDED | 34.3 | 47.0 |
| list verification=APPROVED | 31.9 | 45.3 |
| summary | 16.0 | 29.7 |
| profile detail | 27.8 | 34.4 |
| performance | 16.3 | 31.8 |
| review | 15.3 | 23.8 |

### 4.3 Simulated production latency (ms)

DB round trip ≈0.77 s.

| Request | p50 | p95 |
|---|---|---|
| list | ≈4,630–4,690 | ≈5,430 |
| summary | 2,325 | — |
| profile detail | 6,164 | — |
| performance | 6,137 | — |
| review | 7,630 | — |

**Modeled** from these: opening a profile ran detail, then performance, then review one after another, ≈19.9 s.

With a single shared DB connection (`connection_limit=1`), the full page in simulation **failed**. Summary returned 503 (pool timeout after 10 s), and the list request was aborted at 15 s.

## 5. Browser baseline (local lab, direct DB)

Headless Chromium, production build, admin logged in. Lab data only: there is no field/RUM data.

| Scenario | Result |
|---|---|
| A. Initial navigation | Data visible in 260–274 ms. FCP/LCP 188 ms, CLS 0, TBT 0. 12 JS files, 729,902 B decoded. 5 API requests plus refresh, of which only list and summary belong to the page. The other 3 come from the admin shell: `students/me/notifications/unread-count`, `users/me/profile`, `authorization/me`. |
| B. Hard refresh | 229–242 ms |
| C. Repeat client navigation | 67–161 ms, 0 requests (served from cache) |
| D. Search (typed) | 1 request (debounced), results 342–386 ms after last keystroke, INP (lab) 40–48 ms |
| E. Status filter | 1 request, ≈100–114 ms |
| F. Next page ×2 | 2 requests |
| **F2. Filter change while on page 3** | **2 requests: page 3 was fetched with the new filter, aborted, then page 1. Bug.** |
| **G. Open tutor profile** | **3 sequential requests (detail 132 ms → performance 148 ms → review 187 ms)** |
| H. Document access | 1 request |
| I. Window refocus after 31 s | 5 refetches (refetchOnWindowFocus, staleTime 30 s) |
| J. Back/forward | 0 requests |
| K. Mobile 390 px | 246 ms, no horizontal overflow, CLS 0 |
| Console | 1 `404 Not Found` resource error from the shell. It also appears after the change, and its source was not identified. |

## 6. Defects found during baseline (pre-existing)

1. **Performance class counts were always 0.** They were counted by `live_classes.tutor_id = profile.userId`, but `tutor_id` references `tutor_profiles.id`.
2. **Qualifications showed blank.** The panel read `degreeName` / `graduationYear`, but the API returns `qualificationName` / `completionYear`.
3. **Filter change on page > 1** fired an extra request for the old page number (F2).
4. **Search debounce race.** The debounce timer set on mount reset the page to 1. That could undo a "Next" click made in the first 300 ms.
5. **Document access errors were unhandled.** A failed access call gave the admin no message.
6. **The performance endpoint ran an unrelated platform-wide `courseVersion.count`** on every call.

## 7. Not measured at baseline

| Item | Status | Reason |
|---|---|---|
| Authenticated production / preview timings | BLOCKED | No credentials. Preview is behind Vercel SSO. |
| Field Web Vitals (RUM) | BLOCKED | No RUM source available |
| Baseline memory run | NOT TESTED | The baseline build was replaced before the memory harness was ready. Only the after-build memory was measured. |
