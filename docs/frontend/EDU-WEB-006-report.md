# EDU-WEB-006 — Student Learning Analytics, Progress Reports & Academic Performance

**Status: NOT COMPLETE.** The five routes are built and verified against the real API on a throwaway PostgreSQL. Three required data sources do not exist in the backend (attendance, examination result history, an academic calendar for students), and the existing `/analytics/students/me/*` endpoints cannot be relied on, so several required sections are reported as unavailable instead of being shown. Nothing was committed, no migration was applied and no live data was touched.

## 1. Prerequisites

EDU-WEB-001 to 003 are in place and their suites pass. EDU-WEB-004 and 005 are built but themselves "NOT COMPLETE" because of backend defects (the FK defect that makes `POST /examinations/:id/start` fail, answer-key exposure, and no endpoint listing attempts or results). That gap limits what this sprint can show for examinations.

## 2. What was built (`apps/web`)

| Route | Contents |
|---|---|
| `/student/analytics` | Six metric cards, insights, subject performance, learning activity, "what these figures cover" |
| `/student/analytics/academic-performance` | Subject performance, assignment analytics (counts, on-time/late, marks distribution, submissions by month), examination totals |
| `/student/analytics/course-progress` | Course progress chart and table (completed/pending lessons, status, last activity, link to the course page), learning activity |
| `/student/analytics/attendance` | Honest "not recorded" state |
| `/student/analytics/reports` | Academic Progress Report, with print / save as PDF |

Shared filters (period, course, subject) live in the layout, so every section and chart uses the same values. Components: `StudentAnalyticsOverview`, `PerformanceMetricCard`, `SubjectPerformanceChart`, `CourseProgressChart`, `AssignmentPerformanceChart`, `ExamPerformanceChart`, `AttendanceAnalytics`, `LearningActivityTimeline`, `PerformanceInsights`, `AcademicProgressReport`, `AnalyticsFilters` (`src/components/analytics/`), and the calculations in `src/lib/analytics.ts`. Charts are dependency-free and each carries a visually hidden table. The sidebar's old "Progress" entry (a legacy dashboard) is replaced by "Progress & Analytics".

Not built, because the data does not exist: attendance (all of §9), examination score trend, history and subject comparison, an academic-year filter, study time, classes attended, dated examinations completed. Methodology: `EDU-WEB-006-methodology.md`.

## 3. API mapping

All routes are under `/api/v1`, use the student's bearer token and take the student from the token. The browser never sends a student id. Errors arrive in the `{data, meta, error}` envelope; the shared client maps them, and a failed source is named in the UI while other sections keep working. Timestamps are ISO-8601 UTC (`timestamptz`) and the UI converts to local time. None of the lists below is paginated unless noted.

| Section | Route (method) | Request | Response used | Authorization | Limits |
|---|---|---|---|---|---|
| Course progress | `GET /learning/courses` | – | per course: total/completed required lessons, status, last access | own enrolments | – |
| Enrolments | `GET /enrolments/me/courses` | – | course id, status, created | own | – |
| Assignments | `GET /students/me/assignments` | – | assignment + **latest** submission + released evaluations | own, targeted | earlier attempts not exposed |
| Subject per course | `GET /courses/:id` (public metadata) | – | `subjectName` | public | one request per course |
| Learning activity | `GET /learning/history` | – | course id, event type, time | own | **newest 50 events only**, no filter or paging |
| Examinations | `GET /analytics/students/me/examinations` | optional `assessmentType` | attemptedCount, average/highest/lowest %, passPercentage | own | all-time; ignores date/course/subject |
| Profile | session (`/identity/refresh`, `/users/me/profile`) | – | name, email | own | – |
| Attendance | **none** | – | – | – | – |
| Report | browser print | – | built from the figures above | – | no PDF service |

## 4. Backend gap report

Verified by reading the API source (`services/api/src/modules/learning-analytics/`, `learning-delivery`, `parents/monitoring`) and, for the sources the UI uses, by running them against the throwaway API.

| # | Gap | Effect |
|---|---|---|
| G1 | No attendance data or endpoint. The parent monitoring provider is `NOT_INTEGRATED`. | No attendance rate, trend, course-wise view or history |
| G2 | No endpoint lists a student's released examination results (id, subject, course, date, attempt number, marks, pass flag, whether it counts). | No score trend, history, subject comparison or multi-attempt handling |
| G3 | `/analytics/students/me/examinations` counts every released result, labels all of them `FORMAL_EXAM`, does not apply an attempt policy, and ignores `fromDate/toDate/courseId/subjectId`. | Exam totals cannot follow filters; a retake may be counted twice |
| G4 | `/analytics/students/me/overview`, `/assignments`, `/subjects` and `/topics` accept filters but ignore them. `subjectBreakdown` and `topicAssessments` are always `[]`, so `/subjects` and `/topics` return nothing. | Not used |
| G5 | `/analytics/students/me/overview` blends exam %, assignment %, completion % and consistency with fixed weights (40/30/20/10, held in memory, reset on restart) into one "overall score". | Not shown: it combines incompatible metrics. `totalCoursesEnrolled` counts progress rows, not enrolments, and the consistency figure uses all-time active days ÷ 7. |
| G6 | `/analytics/students/me/assignments` only sees assignments that have a submission row. | Pending would be undercounted, so assignment figures are computed from the full assignment list instead |
| G7 | `GET /analytics/students/me/recommendations` deletes and re-creates rows on every read. | Not used (a read that writes) |
| G8 | `GET /learning/history` returns the newest 50 events, with no period filter or paging. | Activity by date can be incomplete; the page says so |
| G9 | Only the latest submission of an assignment is exposed. | Submission history and resubmission analysis are limited |
| G10 | No student-readable academic calendar or current academic year (the models exist). | No academic-year filter and no calendar-driven default period |
| G11 | No reliable study duration. `validatedLearningMinutes` is summed client-reported watch time. | Study time not shown |

**Smallest safe additions** (none implemented; some need a migration, which needs approval):

1. `GET /students/me/examination-results` — released results only: examinationId, courseId, subjectId, attemptNumber, marks, percentage, passStatus, publishedAt, `countsTowardFinal` (according to the examination's attempt policy).
2. Honour `fromDate`, `toDate`, `courseId` and `subjectId` in the existing analytics endpoints, and fill `subjectBreakdown`.
3. `GET /students/me/attendance` (needs an attendance table and migration) returning session date, course, status (including excused and cancelled) and applicability.
4. `GET /academic-calendar/current` readable by students.
5. Period and paging parameters for `/learning/history`.
6. Make `/recommendations` read-only (compute or read stored rows).

## 5. Security results

- **Isolation (real API):** `analytics-seeded.spec.ts` signs in as student@ and student2@. The second student sees none of the first student's assignment titles, name or email on any analytics page or on the report. The first student's pages show no records marked as another student's.
- **No browser-supplied ids:** every analytics request is a "me" route. Both a mocked and a real-API test assert that the only `/analytics/` call is `/analytics/students/me/examinations` and that no request carries a `studentId` or `userId`.
- **Unreleased results:** examination totals come only from released results. Assignment marks with no release time are ignored (unit and browser tests). Per-result data cannot be shown at all (G2), so no unreleased mark can leak.
- **Session end:** with no session the page redirects to login (mocked test).
- **Secrets:** the built bundle (`.next/static`, 54 files) contains none of `DATABASE_URL`, `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET`.
- RLS, authentication and authorization are untouched; there are no backend changes.

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit tests (vitest), including 23 new analytics tests | 118/118 |
| Production build | Compiled successfully; all five routes listed |
| Mocked browser suite (18 new analytics tests, plus the earlier suites) | 124/124 across two runs: one full run had 123 pass and one failure, a race in my own new test, which I fixed; the analytics tests then passed on a re-run. The earlier tutor 360px page test that once stalled passed on its own and in the full run. |
| Real-API analytics spec on a freshly seeded database | 2/2 |
| Real-API student spec (EDU-WEB-002–004 regression) | 7/7 in a first run; one test failed in a combined run and passed when run alone. I did not look into it: it matches the rate-limit failure seen earlier (HTTP 429 on `/identity/refresh`), but I did not confirm that. |
| Real-API examination spec (EDU-WEB-005 regression) | 4/4 (needs the two FKs dropped in the throwaway DB, as in EDU-WEB-005) |
| Real-API role regression (`real-api.spec.ts`, every section for four roles) | 7/7, no failed API calls |
| Responsive (360 / 768 / 1280 px, all five pages) | No horizontal overflow |

Calculation tests use fixed fixtures (four courses, six assignments including a draft, an unreleased mark and a released evaluation without marks, a resubmission, four learning events) with every expected value derived by hand: overall progress 13 of 19 = 68%, average mark 77.5% from 80 and 75, 4 of 6 submitted, and so on. They also cover division by zero, empty data, course/subject/date/invalid-range filtering and period resolution.

A real-API check of the examination totals with a released result was not repeated in this sprint; the aggregate endpoint was exercised in EDU-WEB-005. The analytics area itself was tested with no released result (the empty state) on the real API and with released results only through the mocked fixtures.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-006-{overview,performance,courses,attendance,report}-desktop.png` and `edu-web-006-{overview,performance,courses,report}-mobile.png`. They come from the real-API run: 10% progress (2 of 20 lessons), 1 of 5 assignments evaluated at 80%, no released results, attendance not recorded. The analytics spec was re-run after the last layout change (report summary rows, full year in month labels), so all screenshots are current.

## 8. Definition of done

- [x] Overview shows verified data, with unavailable shown as unavailable
- [x] Course progress accurate (unit and real-API verified)
- [x] Assignment performance accurate and release-aware
- [x] Subject analytics: lessons and marks, kept separate
- [x] Insights evidence-based
- [x] Filters update all sections that have period data; report built from the same figures
- [x] Student isolation verified; missing data handled; no division by zero
- [x] Desktop and mobile layouts; TypeScript and build pass
- [ ] Examination results with trends, history, subject comparison and multi-attempt handling (G2, G3)
- [ ] Attendance analytics (G1)
- [ ] Academic-year filter and calendar default (G10)
- [ ] Learning activity complete (G8) and study time (G11)
- [ ] Filters applying to examination totals (G3)
- [ ] Server-side PDF (none exists; the browser print dialog is the only export)

## 9. Recommendation

Approve a backend sprint for gap items G1–G3, G8 and G10 (see section 4, including the migration for attendance), then return to finish the examination trend/history, attendance and academic-year parts. The next sprint is EDU-WEB-007 (profile, settings and notifications).
