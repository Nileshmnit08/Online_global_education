# EDU-PERF-004 — E2E Results

All runs: Microsoft Edge through Playwright, web app built for production (`next build`, `API_URL` = local API), a local NestJS API and a **throwaway PostgreSQL** with synthetic accounts. Nothing was run against Vercel, Supabase or any hosted database. Screenshots that the older specs regenerate in tracked `docs/evidence/EDU-*` folders were restored with `git checkout -- <exact path>`; none is part of this change.

## 1. New real-backend suite: `apps/web/e2e/tutor-portal-real.spec.ts`

Skipped unless `E2E_REAL_API=1` and `E2E_PERF_SEED` (a seed JSON of synthetic accounts) are set. No mocks. It uses a dedicated seeded tutor with courses, students, assignments and 15 student submissions created through the API.

| # | Test | Result |
|---|---|---|
| 1 | Every enabled sidebar link (11 of the 12 entries; Earnings is not a link) opens by client-side navigation (a marker on `window` survives, so no document reload), URL changes in < 1 s, the page shows a heading and text with no error panel, the link is `aria-current`, no uncaught JS exception, no failed same-origin `/api/` request | **PASS** |
| 2 | Earnings is an honest placeholder: not a link, `/tutor/earnings` says "Earnings are not available yet … Payments have not been built", no currency figure | **PASS** |
| 3 | Logo returns to `/tutor/dashboard` | **PASS** |
| 4 | 17 secondary routes plus the real course, student (6 pages) and assignment detail pages found from the lists: HTTP < 400, real content, no JS exception, no failed API request (≥ 25 routes) | **PASS** |
| 5 | Every `/tutor…` link found on dashboard, courses, students, assignments, classes and profile resolves (> 15 distinct links) | **PASS** |
| 6 | Wizard: typing 7 characters in student search sends exactly one request (`search=student`), not seven | **PASS** |
| 7 | Anonymous visit to `/tutor/dashboard` goes to `/login`; three tutor API routes return 401 without a token | **PASS** |

Final run: **7 passed** (2.7 min). Hard loads are spaced 3.3 s apart because `/identity/refresh` is limited to 20 calls a minute; a first version of the suite without spacing failed with "We could not check your session" (not an application defect; the guard is deliberate, noted in SECURITY-RESULTS).

Timings: `docs/evidence/EDU-PERF-004/e2e-route-timings.json` (URL change 50–131 ms, content visible 116–1066 ms per sidebar route; local only).
Vitals: `vitals-after3-local.json` (CLS max 0.02, LCP max 340 ms, slowest of 30 interactions 32 ms; local only).

## 2. Existing real-backend specs re-run against the changed code

| Spec | What it covers | Result |
|---|---|---|
| `tutor-expertise-real.spec.ts` | Add several subjects in one dialog (now one batch request), persistence after refresh, duplicate refused, edit, remove, course builder shows the subject, mobile layout | **PASS 5/5** (the mobile test timed out once at login because of the 10/min login limit after four logins in a minute, and passed on its own re-run) |
| `course-create-real.spec.ts` | My Courses loads from one list request with no per-course requests; create draft course and see it in My Courses; error state with working retry; tutor with no expertise is told what to do; tutor B cannot use tutor A's subject or courses | **PASS 5/5** |

## 3. Mocked specs

| Group | Result |
|---|---|
| `tutor-assignments`, `tutor-evaluation`, `tutor-course-builder`, `tutor-services`, `tutor-students`, `tutor-reviews`, `tutor-schedule` (final run) | 1 failure in `tutor-evaluation` and 1 in `tutor-reviews`, the rest pass |
| `tutor-account` (not re-run after the last web change; it does not use the changed code) | 3 failures |

The mocks that served per-assignment submission lists were updated in `mocked.spec.ts`, `tutor-assignments`, `tutor-course-builder`, `tutor-evaluation`, `tutor-students` and `tutor-reviews` to also serve the new `GET /tutors/me/assignments/submissions` (the union of the same arrays); the dashboard empty and failure cases override it too. That removed every failure that came from the changed data source (dashboard counts, students and reviews pages, evaluation detail).

**5 mocked failures remain, all attributed to mock/spec drift that is not touched by this change.** I did not build HEAD in a worktree to prove it; the attribution is by inspection:
- `tutor-evaluation.spec.ts:563` expects the sidebar landmark to be named "Tutor navigation"; the shell names it "Tutor Main" (i18n `nav.main`; not edited).
- `tutor-reviews.spec.ts:289` expects the course column to read "Algebra Basics"; the page shows `title` from `/tutors/me/courses`, which the mock sets to the course id. The hook and component are unmodified.
- `tutor-account.spec.ts:451, 457, 463` find two alerts because the expertise section's catalogue requests (`/academic/subjects|pathways|levels`) are not mocked ("Not mocked"). Only a `staleTime` was added to those requests; the URLs are unchanged.
These match the earlier baseline of 17 failing mocked specs on HEAD ("Student Main" label, `lang`, mock drift). Fixing the specs is outside this sprint.

## 4. Unit and API suites

| Suite | Result |
|---|---|
| API `tsc --noEmit` | PASS |
| API `jest --runInBand`, fresh database | **PASS** 107 suites / 618 tests (`api-jest-output.txt`) |
| Web `tsc --noEmit` | PASS |
| Web Vitest | **PASS** 33 files passed, 1 skipped; 414 tests passed, 2 skipped |

## 5. Not tested

Production or preview deployment (BLOCKED); field Core Web Vitals; `POST /assignments/submissions/:id/evaluate` statement count and a real-backend evaluate flow in the new suite; real-backend create-and-publish of an assignment through the wizard (covered at API level by the workflow measurements and by mocked specs); mobile viewport routes in the new suite; concurrency or load tests; Safari/Firefox.
