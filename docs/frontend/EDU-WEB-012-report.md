# EDU-WEB-012 — Tutor Student Management, Attendance & Performance Monitoring

**Status: NOT COMPLETE.** The student list, profile, progress, assignment history, examination summary, activity timeline and attention indicators are built on what the backend gives a tutor. Attendance (viewing, recording, correcting) cannot exist: the platform has no class sessions and no attendance API. Several other requested items are only partly possible because the API withholds the data (below).

Nothing committed. No migration, `prisma db push`, reset or backend change. No live Supabase data touched; real-API tests ran on a throwaway PostgreSQL and were read-only. No attendance record was created or changed (none can be).

## 1. What a tutor can actually see (verified in code)

`GET /analytics/tutors/me/students[/:studentId]` and `/courses/:courseId` (learning-analytics module) are the only student-level tutor endpoints. They return, per student: `studentId` (no name, photo, level or enrolment status), course completion % (one combined figure), lessons completed, assignment submission rate and average (published evaluations only), examination average (released results only), active learning days, recorded watch minutes. The detail adds assignment counts, examination summary (count, average, highest, lowest, pass %) and `subjects`, which the repository always returns empty. Access is checked server-side: a student outside the tutor's course-expertise scope gets 403 "Student is outside your assigned academic scope."

Per-student assignment history comes from the tutor's own assignments' submissions (`GET /assignments`, `GET /assignments/:id/submissions`), already authorised per assignment.

## 2. Built

| Route | Components | Notes |
|---|---|---|
| `/tutor/students` | `TutorStudentDashboard`, `TutorStudentTable`, `StudentSearchFilters`, `StudentAttentionIndicators` | Cards: Total Students (count), Active Students "—" (status not exposed), Students Needing Attention (from indicators; "—" if submissions fail to load), Attendance Rate "—", Pending Academic Activities (submissions awaiting your evaluation). Search by ID or course; filters: course, learning-progress band, attention; sort: ID, progress, indicators. Progress is shown as a bar only when the API gives a value (null is never 0%). |
| `/tutor/students/[id]` | `TutorStudentProfile`, `StudentAcademicOverview` | Name, photo, level shown as "Not shown to tutors". Courses, progress, lessons, pending/handed-in assignments, released exam count, attendance "not recorded", indicators with evidence, five quick actions. |
| `.../progress` | `StudentProgressChart` | Every figure explained. No overall score (course completion, marks and exam marks are not averaged). Course-/subject-wise progress and pending lessons: stated unavailable. |
| `.../assignments` | `StudentAssignmentHistory` | Title, course, due, submitted, status, evaluation status, marks and feedback **only when published**; drafts and private notes never shown; link to the existing review screen. |
| `.../examinations` | `StudentExamHistory` | Released-result summary only; "none released" state; no per-exam table. |
| `.../attendance` | `StudentAttendanceSummary` | Honest unavailable page. No form, no call. |
| `.../activity` | `StudentActivityTimeline` | Submissions, released evaluations and revision requests with real timestamps, newest first. Other event types stated unavailable. Nothing inferred. |

Every student page is wrapped in `StudentFrame`: nothing is shown until the API has authorised the student; 403 and 404 have their own states; no tutor id is sent from the browser.

**Attention indicators** (all derived from submissions the tutor can already read; rules are printed on the page and unit-tested): 2+ assignments started, not handed in and past due; 2+ late submissions; work returned for revision and not resubmitted. Each shows its evidence with a link. Wording never labels a student. Not assessable, and stated as such: attendance, recent activity, examination trend, assignments never opened. No platform-configured rule exists, so the thresholds are mine and visible.

Replaced: the old EDU-WEB-008 student list/detail (removed from `lists.tsx`); it displayed the backend's weighted overall score, which this sprint forbids.

Not built (no backend): `AttendanceHistory`, `AttendanceEntryForm`, attendance recording/correction, monthly/course-wise attendance, per-exam history, lesson-completion/enrolment/exam/attendance events, last-activity column, enrolment-status and level filters, "recently enrolled" sort.

## 3. API mapping

| Feature | Endpoint (actual) | Auth / authorisation | Used |
|---|---|---|---|
| Tutor students | `GET /analytics/tutors/me/students` | JWT; tutor's students via course expertise × active/in-progress/completed enrolments | yes |
| Per-course students | `GET /analytics/tutors/me/courses/:courseId` | same, filtered | yes |
| Student detail | `GET /analytics/tutors/me/students/:studentId` | 403 outside scope | yes |
| Assignment history | `GET /assignments`, `GET /assignments/:id/submissions` | tutor must manage the assignment (403 otherwise) | yes (capped at 30 assignments, one request each) |
| Course names | `GET /courses/:id` | any signed-in user | yes |
| Student profile (name, photo, level, status) | none for tutors | — | gap |
| Attendance read / record / correct | none | — | gap |
| Per-course / per-subject progress | none (`subjects` always `[]`) | — | gap |
| Per-student examination results | none (summary only) | — | gap |
| Learning activity | none (`student_learning_events` exists, no tutor endpoint) | — | gap |
| Last activity | none for tutors (only `/analytics/students/me/engagement`) | — | gap |

Requests are plain GETs; the page sends no request DTOs. Errors surface as the API's own 4xx message; 5xx as a generic message with retry.

## 4. Backend gap report

* **S1.** No class/session API (EDU-WEB-011 C1), so attendance cannot be linked to a session; the students service itself says "Attendance tracking will appear once live classes are integrated"; parents' attendance provider returns null.
* **S2.** No attendance model, endpoints, correction/audit trail, or duplicate prevention to surface.
* **S3.** Tutors get no student name, photo, academic level or enrolment status (privacy-safe, but it blocks name search, level/status filters, "Active Students").
* **S4.** Analytics progress is one aggregate; `subjectBreakdown` is hard-coded empty; no per-course completion; no total/pending lessons.
* **S5.** No tutor endpoint lists a student's examination results (name, subject, date, marks, max marks) or their release status.
* **S6.** No tutor-facing activity feed or last-activity date.
* **S7.** `overallPerformanceScore` averages unrelated metrics with configured weights; not shown here.
* **S8.** Students with no submission record for an assignment are invisible, so unstarted work cannot be counted as overdue.
* **S9.** No bulk "submissions by student" endpoint: one request per assignment.
* **S10.** The student roster depends on the tutor's self-declared course expertise (G1 from EDU-WEB-009): a tutor can see students of any course they declare.

## 5. Tests (actual results)

* `tsc --noEmit`: exit 0. Vitest: 221 passed (11 new in `tests/students.test.ts`: bands, filters, sorting, indicators and their thresholds, published-only evaluations, timeline, no labelling language).
* Production build: compiled, 7 student routes.
* Mocked Playwright, whole suite: 341 passed, 67 skipped, 1 failed. The one failure was an unrelated student-settings overflow test that hung once under load and passed alone in 1.2 s (rerun). 23 new in `e2e/tutor-students.spec.ts`: cards with dashes, table, search/filter/sort, empty/failure/unjudged states, profile evidence, clean student, 403/404 on every tab, progress explanations, assignments (published only; drafts and private notes absent), no-work state, exams, attendance (no controls, no attendance request), activity ordering, read-only on every page, tabs, 390 px fit on every page.
* Real API on throwaway PostgreSQL (`tutor-students-seeded.spec.ts`, 7/7, read-only): only own student listed; other tutor's student refused on all six pages; unknown id refused; second tutor sees no student; student account redirected; draft evaluation ("Draft feedback", 6/10) never shown; desktop and mobile layouts.
* Regression: tutor-seeded 9 and tutor-courses-seeded 7 pass (two older assertions updated for the new profile wording and for the removed overall score). Earlier suites were unaffected by this sprint's code.
* Secret scan of `.next/static`: 97 files, 0 hits.
* Real bug found by the browser: screen-reader-only text in a scrolled table cell widened the page on mobile; fixed (`relative` on those links).
* Not testable (no backend): attendance recording, duplicate prevention, correction permissions, cancelled-session handling.

## 6. Security and privacy
Tutor-student scope enforced by the API on every read (verified: 403 for another tutor's student on all six pages); the browser never supplies a tutor id; no write calls exist on any student page (asserted); published evaluations only, private notes never; no names, contact or parent data; no exam content or answer keys; no service credentials in the bundle.

## 7. Screenshots
`docs/frontend/screenshots/edu-web-012-{students,student-profile,student-progress,student-assignments,student-examinations,student-attendance,student-activity,other-student}-{desktop,mobile}.png`.

## 8. Acceptance
Met: authorised students listed; search/filters/sorting on authorised rows; profiles; progress as far as the API allows; assignment history; released-exam summary; activity from real events; explainable indicators; cross-tutor blocking; privacy; states; desktop and mobile; tsc; build.
Not met: attendance history, recording and correction (S1, S2); per-exam released results (S5); course- and subject-wise progress (S4); student name/photo/level/enrolment-status display and filters (S3); lesson, enrolment and exam events and last activity (S6).

## 9. Decision needed
A backend sprint is needed for sessions and attendance (with ownership checks, audit and uniqueness), a tutor-safe student profile, per-course progress, per-exam released results and an activity feed. EDU-WEB-013 was not started.
