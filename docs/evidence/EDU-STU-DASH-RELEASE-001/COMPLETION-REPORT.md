# EDU-STU-DASH-RELEASE-001 – Student Dashboard: validation, commit and push

Date: 2026-12-21. Starting commit: `e755a31` on `main` (equal to `origin/main`, confirmed by fetch before work and again before push).

## 1. Engineering gate and waiver
Missing mandatory documents: `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md`.
Sprint-specific waiver **granted by the owner for EDU-STU-DASH-RELEASE-001 only**; it does not waive the gate for any later sprint. Governing documents used instead (read): `docs/architecture/technical-standards.md` (envelope, validation, ASVS L2, WCAG 2.2 AA, test gates) and `docs/adr/0002-api-communication-standards.md` (REST under `/api/v1`, uniform envelope).

## 2. Files
Included (allowlist, staged one path at a time):
- `apps/web/src/app/student/dashboard/page.tsx`
- `apps/web/src/components/student/dashboard/` (`StudentComposition.tsx`, `StudentDashboardHeader.tsx`, `StudentIllustration.tsx`, `cards.tsx`, `student-dashboard.module.css`)
- `apps/web/src/lib/studentDashboard.ts`, `apps/web/tests/studentDashboard.test.ts`
- `apps/web/e2e/dashboard.spec.ts` (rewritten: the old one asserted widgets this redesign removed)
- `apps/web/e2e/mocked.spec.ts` (only the student empty/error tests, hunks at ~177-213; the diff touches nothing else)
- `docs/evidence/EDU-STUDENT-DASHBOARD-UI-001/` (report + 5 screenshots) and this folder.

Deliberately excluded and left uncommitted: all admin-web deletions, `admin-users/accounts.tsx`, every `services/api` change, `SMTP-CONFIG-TEMPLATE.txt`, `e2e/admin-queues.spec.ts`, other `docs/*REPORT*.md`, evidence for PAR-002/003/004/API-FIX/PERF, TUTOR-E2E-001/004, and all modified evidence/frontend PNGs. Parent Dashboard (EDU-PAR-005) is already in `e755a31` and not touched. The student dashboard reuses the unchanged `DashCard`/`DASHBOARD_THEME` exports from `components/parent/dashboard.tsx` (already committed).

## 3. Design validation (against the previously approved redesign)
Verified by the mocked browser suite (24 tests, five viewports 1440/1280/768/390/360) and by screenshots: welcome header with programme line, six white cards (Academic Progress, Upcoming Classes, Recent Activity, Learning Information / enrolled courses, Assignments & Exams, Attendance), notification bell, four-link navigation, navy/blue identity, illustration, radial composition. No fabricated records: every value comes from an API response; empty states are written plainly. PASS (mocked + visual). The example "approved reference image" itself is not in the repository, so pixel-level comparison against it is **NOT TESTED**.

## 4. Functional validation (real API, throwaway PostgreSQL, built API on :3002, built web app)
Throwaway local PostgreSQL 17 with all migrations; no live Supabase account or row touched. Two synthetic students (kidA with an enrolment and attendance, kidB with an enrolment and one assigned assignment).
- Login as each student, dashboard load: 12 API requests, no duplicates, all 200, no console or failed-resource errors (PASS).
- All 17-18 student links shown on the dashboard (header, cards, View all, Details) open their page without an error: dashboard, notifications, courses, assignments, profile, progress, explore, classes (upcoming), attendance analytics, examinations, live classes, certificates, achievements, analytics, messages, settings, and kidB's assignment detail (PASS, real app).
- Own-data rendering: card empty states are shown honestly. With my synthetic data `/learning/courses` returns nothing (no course versions), so the enrolled-courses and progress cards showed their empty states; **the populated card state against the real API is NOT TESTED** (covered by mocked tests only).
- Student sign-up/sign-in flow itself is existing code, not changed here.

## 5. API, security and isolation (real API)
37 scripted checks (`stu.js`, `stu3.js`, `stu-results.json`), then the corrected assignment routes:
- Every endpoint the dashboard calls (`users/me/profile`, `students/me/dashboard`, `enrolments/me/courses`, `learning/courses`, `students/me/assignments|examinations|classes|notifications|notifications/unread-count`): 200 for the student, 401 with no token, 401 for a garbage token; neither student's body ever contained the other's markers (PASS).
- Identity comes from the token: `?studentId=` / `?userId=` of another student is ignored (own data only) (PASS).
- Object-level: another student's assignment detail `GET /students/me/assignments/:id` 403; submit/start on it 403 (the route that accepts students is `/assignments/:id/submissions|start`); random id 404; the owning student can open it (200), start it and submit (201) (PASS).
- One check in my script failed on a wrong expectation (a tutor-only route `GET /assignments/:id` returns 403 to the owning student by role); not an API fault.
- Published-results-only for examinations: not exercised with data (no exam seeded): **NOT TESTED**. Course-enrolment authorization beyond the above: **NOT TESTED**.
- Parent token on a student endpoint returns no student data (the endpoint answers the parent's own empty student view).
Limits: synthetic data, one database; not a penetration test; the unchanged API code was not read line by line.

## 6. Performance and resources
- Dashboard issues 12 requests on load, all required by a visible card, none duplicated; no polling (0 requests in 125 s idle).
- Pagination: attendance asked with `limit=1`, classes with `limit=3`; `discovery/tutors/search?limit=50` is the existing Recent Activity source (not changed).
- Request cancellation and cleanup: handled by the shared TanStack Query hook (aborts on unmount); no new timers or listeners in the student components (code review).
- One Edge run, forced GC: 5.29 MB / 659 nodes / 363 listeners baseline; after 30 route round trips 7.17 MB / 662 nodes / 379 listeners; unchanged after 125 s idle. Nodes flat, a small listener rise (16) and heap rise; a single run cannot rule out a leak or prove it, so no stronger claim is made. NOT TESTED: heap-snapshot diff, long sessions, other browsers.
- Error boundaries: each card shows its own alert and the others keep working (mocked tests, 7 failing-source cases).

## 7. Tests and build (actual results)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npx vitest run` | PASS, 600 passed, 2 skipped (63 files + 1 skipped) |
| `npm run build` | PASS |
| `npx playwright test e2e/dashboard.spec.ts` | 24 passed |
| `npx playwright test e2e/mocked.spec.ts -g "student|Student"` | 81 passed, **2 failed**, both not caused by this change |
| Lint | BLOCKED: `apps/web` has no ESLint config or script |

The 2 failures:
1. "role navigation › every student sidebar entry opens": stale locator. The sidebar is labelled "Student Main" since commit `91605b6`; the spec still looks for "Student navigation" (same cause as the other portals, see EDU-PAR-005 report §11.4).
2. "tutor portal › students: named where known…": times out on a "View student" link in the tutor portal; it is outside every hunk of this change (the diff to `mocked.spec.ts` touches only lines ~177-213) and no tutor code is staged. Not investigated further and not modified.
Neither was edited to get a green result.

## 8. Git
Final status, diff, allowlist and baseline checks are recorded in §9 below.

## 9. Commit, push, deployment
- Pre-push checks: working tree status reviewed; staged diff = the 21 allowlisted paths above (no Parent, admin, tutor, API or unrelated evidence file); commit started from 755a31; git fetch showed origin/main still 755a31 immediately before the push; no force push.
- New commit: **547b9f6** eat(student-dashboard): finalize student portal dashboard.
- Push: 755a31..547b9f6  main -> main confirmed; after a second fetch origin/main = 547b9f6.
- Working tree afterwards: the other 82 uncommitted entries (admin, tutor, API, evidence, PNGs) are preserved.
- Deployment: **NOT VERIFIED / NOT INITIATED.** I did not trigger a deployment and did not check whether the push started one; no deployed-site result is claimed.
- This section was written after the push, so this file differs from the pushed copy and is not committed.