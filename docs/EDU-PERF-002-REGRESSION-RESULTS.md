# EDU-PERF-002 — Regression and security results

All runs against throwaway local PostgreSQL (fresh, migrated 0001–0035) and local production builds. PASS / FAIL as observed. Raw output is in `docs/evidence/EDU-PERF-002/`.

| Check | Result |
|---|---|
| API `tsc --noEmit` | **PASS** (0 errors) |
| API Jest, full, `--runInBand`, fresh DB, real-DB specs enabled (`TEST_DATABASE_URL`) | **PASS — 105 suites, 598 tests, 0 failures** (was 103 / 585; +2 suites, +13 tests added this sprint). `api-jest-output.txt` |
| Web `tsc --noEmit` | **PASS** |
| Web Vitest | **PASS — 33 files + 1 skipped, 414 tests passed, 2 skipped** (`web-vitest-output.txt`) |
| Web production build (`next build`) | **PASS** (126 routes, all dynamic) |
| Mocked Playwright, 30 non-seeded spec files | **599 passed, 17 failed, 34 skipped** (`web-playwright-mocked-output.txt`) — the 17 failures are pre-existing, see below |
| Same 17 failing specs on the committed (HEAD) web code | **17 failed** — identical set (`web-playwright-baseline-HEAD-output.txt`) |
| Seeded / `*-real` Playwright (need a live API with seed data) | **NOT RUN** |
| Lighthouse | **NOT RUN** |
| Production deployment, production DB | **NOT RUN / NOT TOUCHED** |

## Tests added or changed this sprint

| Spec | What it proves |
|---|---|
| `notifications/tests/notifications.service.spec.ts` (new case) | default page 30; total and unread counted once; second page; no duplicates; category filter; unread count independent of filter; another student sees only their own notices |
| `notifications/tests/notification-sync.freshness.spec.ts` (new) | first look awaited; no repeat while fresh; stale look runs behind the response; badge less eager than inbox; overlapping requests share one look |
| `notifications/tests/class-notifications.db.spec.ts` | reminder appears on the first look; reminder appears on the next open after a stale refresh (the old "appears on this open" case was reworded to the first-look case — a deliberate behaviour change, disclosed below) |
| `notifications/tests/in-memory-notifications.repository.ts` | test double now honours `skip`/`take` like the real repository |
| `academic-oversight/tests/academic-oversight.db.spec.ts` (new case) | tutors list: courses = per-tutor rule, distinct students counted once, students never listed as tutors, server-side paging |
| `learning-content/tests/tutor-access.db.spec.ts` (new case) | `tutorTeachingStats` equals `tutorCourseIds` for expertise, group instructor, group subject, ended, inactive/archived and unknown users |
| `students/tests/students-dashboard.db.spec.ts` (new) | `getDashboardBasics` equals the separate reads; missing profile → `null`; unknown user → `null`; no cross-user mix-up; profile created once |

## Behaviour change to be aware of

The inbox no longer waits for a stale records look. A notice that became due seconds ago may appear on the **next** inbox open (≤ one 15 s window) instead of the current one; the first open per person per API instance still waits. `class-notifications.db.spec.ts` previously asserted "visible on the very open" for a person already looked at; it now clears that person's freshness first (first-look case) and a second test covers the stale-refresh case. This is the trade that removed ≈ 2.4 s from every inbox open.

## Security and authorisation checks (all PASS)

* Notifications: each student sees only their own notices (new service test; existing `keeps each person's notifications private` specs; unauthenticated `GET` → 401; another user's notice id → 404; admin monitoring routes 401/403/200 unchanged).
* Admin oversight: tutor/student list endpoints stay behind the admin guard (existing `academic-oversight` rules and access specs pass); the stats query takes only ids already selected by the guarded list.
* Dashboard: `userId` and `roles` come from the verified JWT, never the request; `getDashboardBasics` is parameterised (`Prisma.sql`) and scoped by that id; DB spec checks no cross-user data.
* No shared caching of private data was added anywhere (freshness map holds timestamps only).
* Raw SQL added in this sprint (inbox summary, teaching stats, dashboard basics) uses tagged-template parameters only.

## The 17 Playwright failures (pre-existing; not caused by this sprint)

Verified, not just inferred: the five web files this sprint changed were reverted to HEAD (backed up and restored byte-for-byte, hash-checked), the web app rebuilt, and the same specs re-run — **the same 17 failed**.

| Specs | Failure | Attribution |
|---|---|---|
| `role navigation › every student/tutor/parent/admin sidebar entry opens` (4), `session expires … returns to login`, `dashboard › quick links …`, `tutor-evaluation › sidebar keeps Assignments highlighted`, `tutor portal › sidebar: Earnings is disabled …` | tests look for navigation named "Student navigation" etc.; the committed i18n work labels it "Student Main" | selector/label drift from EDU-WEB-041 |
| `home › has the agreed title and description …` | `<html lang>` is `en-US`, test expects `en` | same i18n work |
| `tutor-account › saving when something goes wrong` (3) | two `role=alert` elements (strict-mode violation); the second is an error box (probably the expertise section, whose endpoint the mock lacks — inferred) | EDU-TUTOR-PROFILE-007 mocks |
| `tutor portal › a new tutor sees explained empty states`, `… courses: search, subject, status and sort`, `… profile shows real fields …`, `tutor courses › curriculum: edit …`, `tutor-reviews › course performance …` | mocks assume per-course `/courses/:id` titles / old copy | course-list contract changes of earlier sprints |

What is **verified** is that the same 17 fail without this sprint's web changes. The *causes* in the table are my reading of each error message (and the earlier PERF-001 triage), not separately proven. These need their own mock/selector fix (out of scope here) and are listed as a remaining item. The full mocked run regenerated 27 tracked screenshots; they were restored by exact path (`git checkout -- <paths>`); `docs/api/edu024-phase4-openapi.json` was regenerated by the API test run and keeps its one intended change (inbox `limit` default 100 → 30).

## Performance regression checks

* `endpoints-final-local.json` (no delay): all 10 measured endpoints 22–48 ms warm p50, unchanged or faster than baseline; oversight tutors 54 → 31 ms, notifications 62 → 27 ms, dashboard 34 → 37 ms (within noise).
* Admin oversight response (809 B), notification payload (18 KB / 20 KB), dashboard payload (4.7 KB): same fields; the heavy user's inbox payload 60 KB → 20 KB because of the smaller default page.
* Button feedback (`button-feedback.json`, real Edge): 13 non-destructive buttons on student dashboard, tutor profile edit and tutor dashboard, click → second animation frame **≤ 30 ms** (target < 100 ms). Save/submit/delete buttons were not clicked, and the tutor dashboard exposed no measurable `main` buttons; this is an indication, not a full interaction audit.
