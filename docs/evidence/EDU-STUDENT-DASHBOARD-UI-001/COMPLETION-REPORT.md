# EDU-STUDENT-DASHBOARD-UI-001 – Completion Report

Date: 2026-12-21 · Branch `main` @ `86bb013` · **Nothing committed, pushed or deployed.**

## 1. Initial Git status
`main`, latest commit `86bb013 perf(parent): dashboard asks only for the sections it shows (EDU-PAR-PERF-001)`. 82 pre-existing uncommitted entries
(deleted admin-web tutor components, `accounts.tsx`, API tutor/users/account-admin work, evidence PNGs, etc.). All left untouched.

## 2. Engineering standards reviewed
- `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` **do not exist**. The sprint says to stop; the owner
  approved a waiver **for this sprint only**, using `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md` (both present).
- Standards followed: existing `/…/me` endpoint pattern (student comes from the token), TanStack Query via `useApi`, no new libraries.

## 3. Existing dashboard audit
- Old `/student/dashboard`: welcome strip, 7 stat tiles, work summary, continue learning, course cards, recent activity, quick links, upcoming
  assignments/exams/classes, learning progress. All real data via hooks in `hooks/student.ts`; no mock data. Old layout was a 2-column grid.
- Parent dashboard (`components/parent/dashboard.tsx`, `family-dashboard.module.css`): `DashCard` (blue title pill, whole-card link overlay), radial
  composition with container queries. **Not modified.**
- Gaps found: no attendance figures on the dashboard; the profile API stores a photo id but offers no way to read the image (initials fallback kept);
  no "board" field exists, so the line shows the student's education level and pathway from `/students/me/dashboard` (e.g. `Class 10 • CBSE`).

## 4. Components created / modified
Created (`apps/web/src/components/student/dashboard/`): `StudentDashboardHeader`, `StudentComposition` (+ connectors), `cards.tsx`
(`AcademicProgressCard`, `UpcomingClassesCard`, `RecentActivityCard`, `EnrolledCoursesCard`, `AssignmentsExamsCard`, `AttendanceSummaryCard`),
`StudentIllustration` (original SVG, no image file), `student-dashboard.module.css`.
Created: `lib/studentDashboard.ts` (pure rules), `tests/studentDashboard.test.ts` (unit).
Modified: `app/student/dashboard/page.tsx` (in place, same route). Reused unchanged: `DashCard`, `Brand`, `Progress`, `EmptyState/ErrorState/LoadingState`,
`JoinLink`, `Badge`, `useCourseSubjects`, `useTutorNames`.
Now unused by the dashboard (left in place, not deleted): `StudentWelcome`, `StudentOverviewCards`, `WorkSummary`, `ContinueLearning`, `QuickLinks`,
`UpcomingAssignments`, `UpcomingExams`, `UpcomingClasses`, `LearningProgress`, `EnrolledCourses`, `RecentActivity`.

## 5. APIs reused / modified
**No backend change, no new endpoint, no migration.** Reused: `/students/me/dashboard`, `/students/me/notifications/unread-count`, `/learning/courses`,
`/enrolments/me/courses`, `/students/me/assignments`, `/students/me/examinations`, `/students/me/learning-activity`, `/learning/history`,
`/students/me/classes?tab=upcoming&limit=3`, `/students/me/attendance?page=1&limit=1`, `/discovery/tutors/search` (tutor names).

## 6. Screenshots
`docs/evidence/EDU-STUDENT-DASHBOARD-UI-001/screenshots/student-dashboard-{1440,1280,768,390,360}.png` (mocked API data, see limitations).

## 7. Test results
| Suite | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run build` | PASS |
| `vitest run` (whole web unit suite) | PASS – 594 passed, 2 skipped (incl. 11 new tests) |
| `e2e/dashboard.spec.ts` (rewritten, 24 tests, 5 viewports) | PASS 24/24 |
| `e2e/mocked.spec.ts` "loading, empty and error states" | 11 pass, **1 fail (pre-existing, see §12)** |
| `e2e/parent-dashboard.spec.ts` | PASS – 47 passed, 1 skipped; parent files untouched |

## 8. Acceptance matrix
| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Authenticated student can access | PASS (mocked) | dashboard.spec header test |
| 2 | Unauthorized cannot access | PASS | signed-out → `/login?next=…`; PARENT → `/parent/dashboard` |
| 3 | Student sees only own data | PASS client-side / NOT TESTED server-side | No id ever sent (asserted); API ownership of the reused endpoints not re-audited or run against a live DB |
| 4 | Name/profile load | PASS (mocked) | Name from session, class • programme from `/students/me/dashboard`. Photo: BLOCKED (API has no image read) – initials shown |
| 5 | Academic progress accurate | PASS | per-subject lesson sums (50%/63%, overall 58%) asserted; unit-tested |
| 6 | Upcoming classes accurate | PASS (mocked) | server `upcoming` tab = SCHEDULED and not ended |
| 7 | Join respects authorization | PASS | Join shown only when server sends `canJoin` + `meetingUrl` |
| 8 | Recent activity accurate | PASS (mocked) | existing `recentActivity()` rules; no filler |
| 9 | Enrolled courses | PASS | name, subject, level, tutor, progress, link to course |
| 10 | Assignments/exams accurate | PASS | merged, soonest first, submitted excluded; no answer keys involved |
| 11 | Attendance matches source | PASS | uses server's `attendanceRate`/tallies; not recalculated |
| 12 | Empty states | PASS | all cards |
| 13 | One card failing doesn't break others | PASS | 7 failure cases + retry |
| 14 | Navigation links work | PASS | header nav, card links, View All |
| 15 | Mobile and desktop layouts | PASS | screenshots reviewed at 1440 / 768 / 390 |
| 16 | No horizontal overflow | PASS | 1440, 1280, 768, 390, 360 with 130-char course name |
| 17 | No duplicate/stale requests | PASS | each endpoint called exactly once on load; no per-course `/courses/{id}` calls |
| 18 | No memory/resource leaks | NOT TESTED | see §11 |
| 19 | Parent dashboard unchanged | PASS | no parent file modified; 47 parent e2e pass |
| 20 | Existing student pages operational | PARTIAL | only the dashboard route changed; classes/assignments/exams/profile pages not re-run beyond the mocked suites below |

## 9. Cards (reference mapping)
Academic Progress, Upcoming Classes, Recent Activity (left); Learning Information, Assignments & Exams, Attendance (right); header + illustration centre.
Desktop ≥1080px container: reference composition with arcs and connector lines. 640–1079: two columns, picture full width. <640: one column.
Not shown because the data does not exist: exam *answers* (deliberately), profile photo, "board" as a separate field, progress trend.

## 10. Security
Dashboard sends no student id; all paths are token-scoped `me` endpoints; `PortalGuard` (existing) redirects signed-out/other roles. No console logging added.
Server-side IDOR protection belongs to the reused endpoints and was **not re-verified here**.

## 11. Performance and memory
- One request per source, shared TanStack cache with the shell bell and other pages; attendance asks for 1 row (summary only); classes limited to 3.
- `useApi` passes an `AbortSignal`, so navigating away cancels pending requests. This sprint adds no timers, event listeners or subscriptions.
- Illustration is inline SVG (no asset download); layout uses CSS grid (no layout JS).
- **NOT TESTED:** heap/long-session profiling, CLS and rendering metrics. "No crash" is not claimed as memory safety.

## 12. Regression and known failures
Failures seen in the runs and **not caused by this change**:
- `role navigation › every {student,tutor,parent,admin} sidebar entry opens` and `session expires… returns to login`: the shell's sidebar is labelled
  "Student Main" etc. (`portal-shell.tsx:134`, committed earlier) while the specs look for "Student navigation". Cause verified; not fixed (out of scope).
- `responsive layout › every tutor/admin page fits…` and `tutor portal › students…`, `sidebar: Earnings…`: files not touched by this sprint; **not investigated individually, no baseline run on a clean checkout.**

Spec changes (not weakening): `dashboard.spec.ts` was rewritten because it asserted widgets the redesign removes (stat tiles, "Hello, Asha", Continue
Learning, Quick links, work-summary counts). Each data rule now has an equivalent test on the new cards. `mocked.spec.ts` student empty/error tests were updated
to the new card names/texts.

## 13. Known limitations
- All browser verification used a mocked API; no run against the real API/seeded DB.
- Accessibility: semantic markup, labelled controls, keyboard focus, text for urgency and ring (no colour-only), reduced-motion respected – checked by tests
  and review. Contrast ratios and a screen reader pass were **not measured**.
- The upcoming-classes "expired" rule relies on the server's `upcoming` tab.
- Tablet (768px with sidebar) renders one column because the content area is under the 1080px container breakpoint.
