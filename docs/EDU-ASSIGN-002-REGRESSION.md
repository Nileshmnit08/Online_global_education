# EDU-ASSIGN-002 — Regression results

Logs in `docs/evidence/EDU-ASSIGN-002/`.

| Check | Result |
|---|---|
| Full API jest on the throwaway database (assignments, submissions, evaluations, examinations, parents, authorization, academic integrity, etc.) | **PASS — 97 suites, 444 tests** |
| API `tsc --noEmit` | PASS |
| API production build (`npm run build`) | PASS |
| Web `tsc --noEmit` | PASS |
| Web production build | PASS |
| Playwright on the built frontend, self-contained specs (610 tests, API mocked) | **595 passed, 11 failed, 4 skipped** |
| Playwright `*-seeded` and `real-api` specs (need a running API plus seed scripts not in the repo) | NOT RUN |
| Playwright UI flow against the real API for the new tutor pages | NOT RUN |

Mocked Playwright results are UI evidence only, not API integration evidence.

## The 11 Playwright failures (reproduced identically when re-run alone with one worker)
None involve `/tutor/assignments`. Causes read from the failure output:
- 8 look for navigation landmarks named "Student/Tutor/Parent/Admin navigation", but the shell now names them `<Portal> <nav.main>` (i18n, EDU-WEB-041): mocked.spec role-navigation ×4, session-expiry, tutor Earnings sidebar, dashboard quick links, tutor-evaluation sidebar highlight.
- 1 expects `<html lang="en">` (home.spec).
- 2 expect the text "No courses are linked to you yet", which no longer exists in the source (mocked.spec tutor empty state, tutor-services).

These are stale tests from earlier sprints. I did not build a clean HEAD to prove they failed before my change, so that attribution rests on the failure messages and on the shell code not being in my diff. They were not fixed (unrelated, not asked).

Side effect: the Playwright run regenerated screenshots committed by earlier sprints; I restored those tracked files with `git checkout` of those paths only.
