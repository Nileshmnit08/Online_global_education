# EDU-STUDENT-VERIFICATION-001 — Independent Verification Report

**Date:** 2026-12-22 · **Branch:** `main` · **Starting commit:** `cba46a0` · **Working tree at start:** ~126 uncommitted entries (other sprints included), all preserved. Nothing was committed, pushed, deployed, stashed or reset. No migration was applied to any shared database.
**Standards read:** EDU-ENGINEERING-STANDARD-001, EDU-ENGINEERING-QA-002 (both present, uncommitted, status "owner approved with amendments"), technical-standards, ADR-0002 (present), both prior completion reports.

## Verdicts

| Sprint | Verdict | Why |
|---|---|---|
| EDU-STUDENT-DASHBOARD-ERROR-UX-001 | **PARTIAL** | Dashboard behaviour verified (mocked API). The shared-component change broke ~60 existing Playwright assertions in other portals (see §C), a request ID is not sent by the client, and nothing is deployed. |
| EDU-STUDENT-PROFILE-TUTOR-001 | **FAIL as delivered → PASS after one fix (local, uncommitted)** | The endpoint returned HTTP 500 for every student on a real schema (`pps.slug` does not exist). Fixed to `pps.seo_slug`; 13/13 real-PostgreSQL tests then pass. Not deployed (prod returns 404). |
| Overall | **PARTIAL** | Implementation complete locally; unit, DB-integration and mocked-E2E evidence exists for the dashboard and tutors; production deployment NOT verified (feature absent on prod); regression suite red. |

## Defect found and fixed (within sprint scope)

**D-1 (critical) — `GET /api/v1/students/me/tutors` fails on a real database.**
- Repro: apply all 37 migrations to empty PostgreSQL, enrol a student in a course with a tutor, call `StudentsRepository.findAssignedTutors`. Result: `PrismaClientKnownRequestError 42703: column pps.slug does not exist` (all 12 DB tests failed).
- Root cause: `tutor_public_profile_settings` has `seo_slug`, not `slug` (migration 0021). The prior sprint only tested against an in-memory repository, so it reported PASS.
- Fix: one token, `services/api/src/modules/students/students.repository.ts:267` → `pps.seo_slug as public_slug`. `/tutors/[slug]` resolves by `seoSlug`, so the link is consistent.
- Re-test: 13/13 DB tests pass; API typecheck 0.

## A. Dashboard error UX (Playwright, **mocked API — proves UI behaviour only**)
New spec `apps/web/e2e/student-verification-001.spec.ts`: **12/12 PASS** (port 3111).

| Case | Status | Evidence |
|---|---|---|
| A Normal: cards load, no alerts, no stale banner | PASS | test 1 |
| B/C Single and multiple independent failures; other cards work; no horizontal overflow; no "Prisma/supabase" text | PASS | test 2, screenshots `dashboard-multi-failure-{desktop,mobile}.png` |
| D Offline message, reconnect refetches failed section without reload, offline notice clears | PASS | test 4 |
| D Real request timeout (25 s `REQUEST_TIMEOUT_MS`) | NOT TESTED (source-inspected only: `AbortSignal.timeout` in `api.ts:216`) |
| E Stale data kept + banner on failed refresh; banner clears on successful refresh | PASS | test 3, `dashboard-stale-banner.png` |
| F 403: not retried (1 request), no Try-again button | PASS | test 5 |
| F 401 on a section: ≤3 requests (no endless retry) | PASS | test 6 |
| F Expired session → login redirect | NOT TESTED by me; original `mocked.spec.ts:210` times out (see §C) |
| G Rapid retry clicks (5) add ≤3 requests; button disabled while fetching | PASS | test 7 |
| G Navigating away: no stray alert on next page | PASS | test 11. Old-response-overwrite protection relies on TanStack Query's per-key cache — not separately tested |
| H `Retry-After: 4` honoured (next attempt ≥3.8 s later) | PASS | test 8 |
| H Exponential backoff (≥1 s then ≥2 s, 3 attempts total, plus jitter) | PASS | test 9 |
| H Request ID propagated | **PARTIAL** — server generates/echoes `x-request-id` in header, body and logs (filter + interceptor reviewed); the **browser does not send one and never shows it** (`api.ts` has no `x-request-id`) |
| H No sensitive data in errors | PASS for UI text (mock error "Prisma … supabase" never rendered). Server side: code reviewed only; client-supplied `x-request-id` is echoed unsanitised into logs/header (low-risk log-injection note) |

Original `dashboard-error-resilience.spec.ts`: 2 of 4+ tests FAIL. Both are **test defects, not product defects**: the stale test navigates away/back inside the 30 s `staleTime`, so no refetch ever occurs; the offline test hits a strict-mode violation because the offline text legitimately appears twice (header banner and card). Originals left unmodified; my spec covers the same behaviours correctly.

## B. Assigned tutors
**Relationship query reviewed** (`students.repository.ts:199-284`). Sources match the platform's single rule `tutorCourseIds` (`learning-content/tutor-course-access.ts`): `tutor_subject_expertise.course_id`; active, date-valid `group_instructors` + non-archived `academic_groups`; active `group_subjects` + non-archived groups. Scoped by active `student_course_enrolments`, institution, tutor account `ACTIVE` and not deleted.
**Pathways compared:** no additional tutor-assignment pathway found in the codebase (`student_class_assignments`, `academic_group_memberships` are membership tables; tutor "My Students" counts via course enrolments, same as here). Observations, not defects: (1) the status list includes `IN_PROGRESS`/`ENROLLED`, which are not valid values in the `student_course_enrolments` CHECK constraint (harmless); (2) `COMPLETED` enrolments are excluded here but counted by the tutor/admin report rules — a product decision; (3) a student with no `student_profiles` row gets no institution filter.

**Real PostgreSQL** (throwaway embedded PG 17 on 127.0.0.1:55432, all 37 migrations + RBAC seed applied; never Supabase) — `student-tutors.db.spec.ts` **13/13 PASS** after fix:
B single tutor ✔ · C two tutors / two courses ✔ · D one tutor, two courses → one card ✔ · E no tutor → `[]` ✔ · F tutor removal → gone ✔ · F2 former tutor loses `tutorCourseIds` access ✔ · G DROPPED enrolment → not shown, row preserved ✔ · group_instructors (active ✔; ended, INACTIVE, archived group excluded ✔) · group_subjects (active ✔, inactive excluded ✔) · institution isolation ✔ · student isolation ✔ · suspended tutor excluded ✔ · slug only when `PUBLISHED`, no email/phone/payout in payload ✔.
**HTTP layer** (controller/service Jest, in-memory): `@Roles('STUDENT')`, id taken from the token only (no id parameter, so IDOR by changing ids is structurally impossible) — PASS at unit level. Observed 401/403 statuses over real HTTP with a real DB: **NOT TESTED** (no seeded API was started). UI cases (single, multiple, one-tutor-multi-course, empty, error≠empty, no studentId in URL, 360 px) are in `student-profile-tutors.spec.ts`, mocked: PASS in the regression run.

## C. Build, automated tests, regression
| Check | Result |
|---|---|
| API typecheck | PASS (exit 0) |
| API `students` Jest, with DB | **27/27 PASS, 0 skipped** (the "6/11 + 1 skipped" earlier was the DB suite skipping without `TEST_DATABASE_URL`; now run for real) |
| Web typecheck | PASS |
| Web Vitest | 616 passed, 2 skipped — skips are `apiUrl.live.test.ts` (needs `CHECK_DEPLOYED_API`), deliberate |
| Web production build | PASS |
| Lint | **BLOCKED** — no ESLint config (Standard gap G-1); not substituted by typecheck |
| Playwright port conflict | Port 3001 was free this time; ran on 3111 via `PLAYWRIGHT_PORT`. Several specs hardcode `localhost:3001` (about, contact, home) and fail with `ERR_CONNECTION_REFUSED` when run on another port |
| Playwright, student-profile-tutors + dashboard + dashboard-error-resilience | 30 passed, 2 failed (the two test defects above) |
| Playwright, full mocked suite (34 spec files; seeded/real/live excluded) | **747 passed, 8 skipped, ~70 FAILED**; serial re-run of the failures: all 70 fail again (not load flakiness) |

**Failure attribution (honest):** a baseline build of `HEAD` could not be produced (Turbopack would not resolve a junctioned `node_modules`), so causes are classified from the failing assertions, not proven by A/B.
- *Attributable to the error-UX change (≈ 45):* tests asserting the old wording or timing — "Could not load this…", "The server took too long to respond", offline/DB-unavailable messages (admin-tutors-perf, admin-queues, admin-accounts, tutor-account, tutor-verification, tutor-progress, parent-dashboard*, enrolment, course-ai-states, mocked.spec error states). Cause: the shared `ErrorState` now ignores the page-specific `message` whenever an `error` is passed, and `retry` went from 1 to 2 with 1 s/2 s backoff, so errors appear ≥3 s later than the 5 s assertions allow. This changes behaviour that earlier approved sprints (EDU-TUTORS-PERF-001, EDU-PAR-00x) explicitly specified. **Owner decision needed**: update those tests to the new wording, or let pages keep their specific messages.
- *Environment:* about/contact/home (hardcoded port 3001), clipboard permission.
- *Unattributed (≈ 15):* every-sidebar-entry opens ×4, responsive 360/768/1280 px, tutor-assignments wizard, tutor-course-builder, lesson-player, curriculum, tutor-students, tutor-reviews, tutor-services, tutor-evaluation sidebar. These may stem from other uncommitted sprints (student dashboard redesign, admin-web deletions) and are **not verified either way**.

## D. Performance and resources
- Duplicate calls: rapid retry clicks produce ≤3 requests (test 7); 403 produces exactly 1 request; 401 ≤3.
- Tutors endpoint: one SQL statement per request (CTE) plus in-memory dedupe — no N+1 by inspection. Query plans/latency NOT MEASURED.
- Timers/listeners: `useNetworkRecovery` and `SlowLoadingNotice` clean up their listener/timer in effect cleanups (inspected). Long-session heap/DOM/listener measurement: NOT TESTED.
- `Retry-After` is read client-side; whether the live API actually emits it on 429 was not exercised.

## E. Production verification (unauthenticated probes only; no data touched)
- `GET https://online-global-education-api.vercel.app/api/v1/students/me/tutors` → **404** (route not deployed). `/students/me/dashboard` → 401 (normal). Responses carry no `x-request-id`, i.e. the API on prod predates the exception-filter change.
- `/student/profile` returns 200 (login shell). Authenticated production checks: **BLOCKED** (no approved test credentials supplied). **Neither sprint is deployed to production.**

## F. Files changed by this verification
- Fix: `services/api/src/modules/students/students.repository.ts` (1 token).
- New tests: `services/api/src/modules/students/tests/student-tutors.db.spec.ts`, `apps/web/e2e/student-verification-001.spec.ts`; screenshots in this folder.
- Throwaway PostgreSQL and the temporary worktree were local scratch only (worktree removed).

## Open items
1. Decide how to resolve ~45 error-wording/timing test failures caused by the shared `ErrorState`/retry change (blocking for any release gate).
2. Triage the ~15 unattributed failures against a clean baseline.
3. Client should send/surface `x-request-id` if end-to-end tracing is required.
4. Seeded real-HTTP check of 401/403/IDOR for `/students/me/tutors`; authenticated production check after deployment.
5. Product decisions: COMPLETED enrolments; students without a profile row; ESLint (G-1).
6. Commit/push/deploy remain unapproved; fix D-1 is uncommitted.
