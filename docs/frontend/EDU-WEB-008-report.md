# EDU-WEB-008 — Tutor Portal Foundation, Dashboard & Navigation

**Status: NOT COMPLETE.** The tutor portal pages are built and verified against the real API on a disposable database. Several required features have no backend support: class scheduling, tutor-wide student names, enrolment status, a tutor activity feed, and a tutor course assignment that the platform controls. Per the sprint rules these are documented as blockers and not worked around. Two backend authorization gaps (section 5) should be fixed before this portal is used with real data. Nothing was committed. No migration, `prisma db push` or reset was run. No live Supabase data was touched. All browser runs used a throwaway embedded PostgreSQL.

## 1. Prerequisites (§2)

The student portal (EDU-WEB-001–007) exists. EDU-WEB-005, 006 and 007 are themselves NOT COMPLETE for backend reasons, and none of those gaps blocks this sprint. Authentication and portal role guards exist. A tutor profile model and tutor↔course link exist (see G1). **No class, session or live-class model exists** (`AcademicClass` is a school grade grouping, not a session). **No tutor dashboard, course-list, student-list, activity or notification endpoint exists.**

## 2. What was built

| Route | Content |
|---|---|
| `/tutor/dashboard` | `TutorWelcome`, `TutorStatistics`, `TutorSchedulePreview`, `TutorPendingEvaluations`, `TutorCoursePreview`, students preview, `TutorActivityTimeline` |
| `/tutor/profile` | `TutorProfileCard` plus details: contact, category, role, experience, languages, subjects, biography, qualifications, verification. No editable fields; "Edit profile" opens `/tutor/settings` |
| `/tutor/courses` | Course cards with search, subject filter, status filter, sort by name or student count. The existing services tool is kept below |
| `/tutor/students` | Students listed by short ID with course filter, search and "View student" |
| `/tutor/students/[studentId]` | Learning figures for one authorised student |
| `/tutor/classes` | Honest "not connected yet" notice. The existing availability calendar is kept below |
| `/tutor/assignments` | Pending/Evaluated tabs from the tutor's own assignments. The existing assignment console is kept below |
| `/tutor/notifications` | The existing notification centre (the API keys notifications by user, so it works for tutors) |
| `/tutor/settings` | Existing settings and onboarding, unchanged |

Sidebar (10 entries): Dashboard, My Courses, My Students, Class Schedule, Assignments, Student Performance, Reviews & Ratings, Earnings (disabled "Soon", not a link), Notifications, Profile & Settings. The header bell now works for tutors. Code is in `src/lib/tutor.ts`, `src/hooks/tutor.ts`, `src/components/tutor/`, `src/app/tutor/`. The existing nav, shell and legacy tools are reused, with no parallel frontend.

### How each dashboard figure is derived

| Figure | Source | Caveat |
|---|---|---|
| Active Courses | tutor expertise rows that carry a `courseId` | Self-declared link (G1), not an admin assignment |
| Total Students | `GET /analytics/tutors/me/students` length | Backend counts ACTIVE, IN_PROGRESS **and COMPLETED** enrolments, so it is not strictly "active". Labelled in the UI |
| Pending Evaluations | submissions on the tutor's non-draft assignments in `SUBMITTED, LATE_SUBMITTED, RESUBMITTED, UNDER_REVIEW` | Same states the backend accepts for evaluation. One request per assignment (first 30) |
| Upcoming and Completed Classes | none | Shown as "—" with a reason, never as zero |
| Recent activity | submission and evaluation records on the tutor's assignments | "Class completed", "Course updated" and "Student enrolment" events are not recorded and are not shown. The UI says so |

Student names, photos, grade levels and enrolment status are not returned to tutors. Students are shown as "Student ab12cd34" and the page states this. Photos are not available for tutors either: only a reference is stored, so initials are shown.

## 3. API mapping (§11)

Envelope `{data, meta, error}` under `/api/v1`. All routes need a bearer token. "Role" is the route's `@Roles` guard where one exists.

| Feature | Method + route | Request | Response (fields used) | Role / authorization | Errors seen |
|---|---|---|---|---|---|
| Tutor profile | GET `/tutors/me/profile` | – | `{profile{id,professionalDisplayName,headline,professionalBio,experienceYears,verificationStatus,city,timezone,profileCompletionPercentage,…}, categories, qualifications, experiences, expertise, languages, documents, completion}` | **No role guard (G2)**; self | 401 |
| Name, email, mobile | GET `/users/me/profile` | – | `{email,mobileNumber,emailVerified,mobileVerified,profile{firstName,lastName,displayName}}` | Self | 401 |
| Verification | included in profile; also GET `/tutors/me/verification-status` | – | `{verificationStatus,onboardingStatus,submittedAt,verifiedAt}` | Self | – |
| Course link | GET `/tutors/me/expertise` and in profile | – | `{expertise:[{id,subjectId,courseId,educationLevelId,experienceYears}]}` | **No role guard** | – |
| Course detail | GET `/courses/:courseId` | – | `{courseName,subjectName,educationLevelName,status,shortDescription,difficultyLevel,…}` | Authenticated | 404 |
| Course student count | GET `/analytics/tutors/me/courses/:courseId` | – | `{courseId,learnerCount,learners[]}` | Roles TUTOR, TEACHER, ACADEMIC_MANAGER, admins; scope by student set (G3) | – |
| Students | GET `/analytics/tutors/me/students` | – | `[{studentId,hasSufficientData,overallPerformanceScore,overallCategory,courseCompletionPercentage,totalCoursesEnrolled,…}]` | Same roles; students of the tutor's linked courses with ACTIVE/IN_PROGRESS/COMPLETED enrolment | 403 for student/parent |
| Student detail | GET `/analytics/tutors/me/students/:studentId` | – | `{overview{…},assignments{…},…}` | Same roles; a student outside scope returns 403 "Student is outside your assigned academic scope." | 403 |
| Tutor's assignments | GET `/assignments` | optional `courseId` | `[{id,courseId,title,status,dueAt,maximumMarks,createdBy,…}]` | Roles TUTOR…; only assignments the tutor created (admins see all) | 403 for student/parent |
| Submissions | GET `/assignments/:id/submissions` | – | `[{id,studentId,submissionStatus,submittedAt,isLate,evaluations[],…}]` | Creator or a tutor linked to the course; otherwise 403 "You are not authorized to manage or grade this assignment." | 403 |
| Notifications | GET `/students/me/notifications` (+ read, read-all) | – | `{notifications,unreadCount}` | Keyed by the user id, so it works for tutors although the path says `students` | 401 |
| Availability | GET `/tutors/me/availability/calendar` | `view,viewerTimezone` | `{availableSlots,…}` | Self | – |
| Class schedule, tutor dashboard, tutor activity, tutor notifications, tutor course list | **none exist** (probed `/tutors/me/classes`, `/courses`, `/students`, `/dashboard`, `/activity`, `/notifications`, `/live-classes`, `/classes`, `/tutors/me/sessions` → all 404) | – | – | – | 404 |

## 4. Missing backend API report

| # | Gap | Effect | Smallest safe addition |
|---|---|---|---|
| B1 | No class or live-session model or endpoint | No today/upcoming/completed/cancelled classes, no calendar, two dashboard stats unavailable | A `class_sessions` table and `GET /tutors/me/classes` (needs a migration, which needs approval) |
| B2 | No tutor dashboard aggregate | The client joins 4 to 40 requests per load | `GET /tutors/me/dashboard` returning counts and lists |
| B3 | No tutor-facing student list with name, avatar, grade level and enrolment status | Students shown only by ID; course and status filters limited | `GET /tutors/me/students` returning the authorised fields only (name, level, status, course, last activity) |
| B4 | No tutor course list | Courses derived from expertise rows plus N detail calls | `GET /tutors/me/courses` with counts |
| B5 | No tutor-wide submission list | One request per assignment | `GET /tutors/me/submissions?status=pending` |
| B6 | No tutor activity feed | Timeline limited to submissions and evaluations | Activity endpoint or reuse of the audit log |
| B7 | Tutor notifications live under `/students/me/…`; only PLATFORM-category tutor events are produced | Bell works but is almost always empty | Alias route; emit tutor events (new submission, enrolment) |
| B8 | Student names and photos are not exposed to tutors | See B3 | Add to B3 |
| B9 | Profile photo is a reference only | Initials shown | Same signed-URL work as EDU-WEB-007 G1 |
| B10 | Subject names for expertise are ids only | Subjects derived from course detail | Include names in the expertise response |

## 5. Role-based security results

Live probe `verify-tutor.js` on the throwaway database (`tutor-probe*.txt`) plus the browser suites:

**Enforced correctly**
- Student → `GET /assignments` returns 403 "Insufficient role permissions"; parent → 403. Student and parent → `GET /analytics/tutors/me/students` return 403.
- Tutor → `GET /admin/users` returns 403 "Missing required permissions".
- A tutor cannot open another tutor's assignment or submissions (403) or a student outside their scope (403). The UI shows the message and no figures.
- Browser: student, parent and admin visiting `/tutor/*` are redirected to their own dashboard. A tutor visiting `/admin/*` or `/student/*` is redirected to `/tutor/dashboard`. An anonymous visitor goes to `/login?next=…` (seeded and mocked tests).
- The sidebar is not the security boundary. Direct URLs were tested.

**Backend gaps found (not fixed; out of scope and need approval)**
- **G2 (important): `/tutors/me/*` has no role guard.** A student, parent or admin calling `GET /tutors/me/profile` receives 200 and **a tutor profile row is created for them** (a read that writes). Confirmed on the throwaway DB for all three roles. The portal guard hides this from the UI only.
- **G1 (important): a tutor links themselves to any course.** `POST /tutors/me/expertise` with any `courseId` returned 201 for an unverified DRAFT tutor. That link is what grants "assigned course" access to enrolled students' learning figures (the analytics and `isTutorAssignedToCourse` checks read it). The link should be created or approved by an administrator.
- **G3: course analytics are scoped by student, not by course.** `GET /analytics/tutors/me/courses/:courseId` for a course the tutor is not linked to returned learners who are in the tutor's student set. The student detail endpoint exposes that student's cross-course totals. The UI only requests linked courses.
- Tutor profile and verification reads work for any authenticated user (see G2).

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit (vitest) | 151/151 (13 new in `tests/tutor.test.ts`: pending/evaluated derivation, activity events, course filter and sort, student join and filter, verification labels) |
| Production build | compiled; `/tutor/{dashboard,profile,courses,students,students/[studentId],classes,assignments,notifications}` listed |
| Mocked browser suite | 195 tests: the full run passed 191 and failed 4 existing nav/responsive tests that clicked the new disabled Earnings entry; after fixing them, the 19 nav/responsive tests passed on a targeted re-run (the full suite was not re-run end to end). Includes 36 new `tutor portal` tests: statistics, empty states, API failure shows a dash not zero, filters/sort, scope refusal, role redirects, session expiry, no overflow at 360/768/1280 on 8 routes) plus the existing nav and responsive tests updated to skip the disabled entry |
| `tutor-seeded` (real API) | 9/9 |
| `account-seeded` / `analytics-seeded` / `student-seeded` / `exam-seeded` / `real-api` | 9/9, 2/2, 7/7, 4/4, 7/7 |
| `.next/static` secret scan | 71 files checked against `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`; 0 hits |

Notes:
- Seeded suites must run on a fresh throwaway DB, about 70 s apart (login/refresh throttling). Order: account → analytics → tutor → student → exam. `student-seeded` adds a submission, which raises the tutor's pending count; the tutor spec therefore checks that the dashboard figure and the assignments tab agree, not a fixed number.
- The tutor data was seeded on the disposable database: the tutor linked to the Algebra course and the seeded assignments assigned to the tutor. This is a test fixture, not live data.
- Not verifiable here: cross-tutor isolation between two tutors (only one tutor account exists). It is covered at API level by the 403 results above.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-008-{dashboard,courses,students,student-detail,classes,assignments,profile,settings,notifications}-{desktop,mobile}.png`. Desktop is 1440 px and mobile is 390 px, with no page-level overflow on mobile.

## 8. Definition of done

- [x] Tutor Dashboard renders; tutor navigation works (Earnings disabled, not misleading)
- [x] Tutor profile displays real data
- [x] Courses and students shown from the authorised relationships the API exposes
- [x] Pending evaluations display from the tutor's assignments
- [x] Dashboard metrics use verified data; unavailable ones show "—" with a reason
- [x] Role-based route protection works in the UI and API for student, parent, admin and anonymous
- [x] Loading, empty, error, unauthorised and expired-session states
- [x] Desktop and mobile layouts; TypeScript, tests and build pass; screenshots and reports submitted
- [ ] Class schedule shows real records (B1)
- [ ] Student names, level, enrolment status and last activity (B3/B8)
- [ ] Course and student authorisation controlled by the platform rather than tutor self-declaration (G1)
- [ ] Cross-tutor access blocked by the backend end to end (G1/G3 and the unguarded `/tutors/me/*`, G2)
- [ ] Dashboard "Completed classes" and the full activity feed (B1/B6)

## 9. Recommendation and next sprint

Run a short backend sprint before EDU-WEB-009. It should cover: a role guard on `/tutors/me/*` and a no-write profile read (G2); admin approval of tutor↔course links (G1); course-scoped analytics (G3); a tutor dashboard/students/courses endpoint set (B2–B4); and a class-session model, which needs a migration and therefore your approval (B1).

Next sprint: **EDU-WEB-009 — Tutor Course Management, Curriculum & Teaching Materials**. It depends on the same course-link authorisation fix.
