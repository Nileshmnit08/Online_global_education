# EDU-WEB-002: Student Dashboard, Functional Integration and Real Data

Date: 11 December 2026

## Status

**Not complete.** The dashboard is built and shows real API data, but one acceptance criterion fails:

- **Student data isolation is not met.** `GET /students/me/examinations` returns the user IDs of other students. The defect is in the backend and was not changed in this sprint.

A second backend defect means **students cannot submit assignments** on the current database schema.

## Backend defects

### 1. Examination list exposes other students' IDs

Each examination in the response carries its full `targets` array, which can include other students' user IDs. The dashboard does not display them, but any student can read them from the network response.

- Source: [assessments.service.ts](../../services/api/src/modules/assessments/assessments.service.ts#L317-L319) returns the repository records unchanged; [assessments.repository.ts](../../services/api/src/modules/assessments/assessments.repository.ts#L337) includes `targets`.
- Proposed fix: omit `targets` from the student response, or return only the caller's own entry.

### 2. Assignment submission returns 500

`POST /assignments/{id}/submissions` fails on the foreign key `assignment_submissions_student_id_fkey`. Migration `0001` created the table with `student_id` referencing `students(id)`. Migration `0026` defines it as referencing `users(id)`, but uses `CREATE TABLE IF NOT EXISTS`, so that definition was never applied. The API writes a user ID.

- Proposed fix: a new migration (0030) that moves the foreign key to `users(id)`. It needs approval and was not written or applied.
- The In Progress, Submitted and Evaluated states were tested only after dropping this key in a throwaway database.

### 3. First dashboard call for a new student returns 500

`GET /students/me/dashboard` failed on the first call for each of three new students, and one such failure appeared in the final browser run. The web app's single retry recovers. The likely cause, not confirmed, is concurrent requests racing to create the student profile.

### Smaller findings

- `/analytics/students/me/subjects` always returns an empty breakdown. Subject progress is computed from course lesson counts instead.
- `/students/me/*` endpoints are not limited to the student role. A tutor can call them and receives only their own records.
- `/examinations/{id}/instructions` returns 403 for `SCHEDULED` examinations, although the list includes them. The View action for such an exam shows an error.

## API mapping

| Dashboard area | Endpoint | State |
| --- | --- | --- |
| Welcome, academic level | `/students/me/dashboard` | Integrated. Academic level was not tested with data. |
| Notifications shortcut | `/students/me/notifications` | Integrated (unread count) |
| Courses and progress | `/learning/courses`, `/enrolments/me/courses`, `/courses/{id}` | Integrated |
| Course details | `/learning/courses/{id}` | Integrated |
| Lesson player | `/learning/courses/{id}/outline`, `/learning/courses/{id}/continue`, `/learning/lessons/{id}`, `/start`, `/complete` | Integrated (existing player) |
| Assignments | `/students/me/assignments`, `/students/me/assignments/{id}` | Integrated, view only |
| Examinations | `/students/me/examinations`, `/examinations/{id}/instructions` | Integrated, view only. See defect 1. |
| Recent activity | `/learning/history`, `/students/me/learning-activity`, plus assignments and enrolments | Integrated |
| Live classes | None | Unavailable |

### Not available from the API

| Item | What the dashboard shows |
| --- | --- |
| Live classes | "Not available yet"; the overview card shows a dash, not 0 |
| Progress trend | "Progress trend not available" |
| Tutor name per course, course image | Omitted |
| Profile photo | The student's initial |
| Exam attempts list, attendance | No exam completion or attendance entries in recent activity |

Assignment and examination lists are not paginated by the API. Learning history is capped at 50 entries. Taking examinations was out of scope.

## How the figures are calculated

- **Overall progress** is weighted by required lessons (completed ÷ required across courses). Courses are not averaged equally. With no required lessons, no percentage is shown.
- **Pending assignments** are those with no submission, one in progress, or one returned for revision. A pending assignment past its due date is Overdue.
- **Upcoming exams** are `PUBLISHED`, `SCHEDULED` or `LIVE` with an end time in the future.
- Submission statuses are mapped to display labels in [student.ts](../../apps/web/src/lib/student.ts). Database values are unchanged, and unknown values are shown as they are.

## Changes

All sprint changes are in `apps/web/`. No backend, database schema or migration changes.

| File | Change |
| --- | --- |
| `src/lib/student.ts`, `src/hooks/student.ts` | New: types, status and progress rules, data hooks |
| `src/components/student/` | New: `StudentWelcome`, `StudentOverviewCards`, `EnrolledCourses`, `UpcomingAssignments`, `UpcomingExams`, `UpcomingClasses`, `LearningProgress`, `RecentActivity`, `badge` |
| `src/app/student/dashboard/page.tsx` | Rebuilt from the components above |
| `src/app/student/courses/[courseId]/`, `assignments/[assignmentId]/`, `examinations/[examId]/` | New detail pages |
| `src/app/student/[section]/page.tsx`, `src/components/query.tsx` | Courses and examinations lists reuse the new components; refetch on mount |
| `tests/student.test.ts`, `e2e/mocked.spec.ts`, `e2e/student-seeded.spec.ts` | New and extended tests |

Each section loads on its own and has loading, empty and error states. A failed request shows an error, not 0. Data is refetched when a section mounts, so completed work appears on return to the dashboard.

## Test results

| Check | Result |
| --- | --- |
| TypeScript | Pass |
| Unit tests | 39 of 39 passed |
| Production build | Pass |
| Browser tests, mocked and real API | 47 of 47 passed. One 500 logged (defect 3). |
| Browser tests, seeded student data | 5 of 5 passed |
| API isolation and response checks | 57 of 58 passed. The failure is defect 1. |
| Existing API against live Supabase, in one rolled-back transaction | 37 of 37 passed |
| Secret patterns in the browser bundle | None found |

### Security results

| Attempt | Result |
| --- | --- |
| Open another student's assignment, exam or course by ID or URL | Refused (403 or 404) |
| Call student endpoints without signing in | 401 |
| Tutor or parent opens a student's detail records | Refused |
| Send another student's ID as a request parameter | Ignored |
| Evaluator's private notes in student responses | Not returned |
| Questions or answers in the examination list | Not returned |
| Other students' IDs in the examination list | **Returned (defect 1)** |

### Test limits

- Seeded and browser tests against a real API used a throwaway local PostgreSQL 17.12, not Supabase.
- Web registration and login were not run against live Supabase, because test accounts could not be deleted afterwards.
- The seeding scripts are in a temporary folder and not in the repository, so `student-seeded.spec.ts` cannot yet be rerun from the repository alone.

## Screenshots

- [Desktop](screenshots/edu-web-002-student-desktop.png). The sidebar stops partway down because this is a full-page capture.
- [Tablet](screenshots/edu-web-002-student-tablet.png)
- [Mobile](screenshots/edu-web-002-student-mobile.png)

## Proposed backend sprint

Do this before closing EDU-WEB-002:

1. Remove other students' IDs from the examination list (defect 1).
2. Approve and apply migration 0030 for assignment submissions (defect 2).
3. Fix the first-call dashboard failure (defect 3).

Then rerun the isolation checks. The smaller findings can follow.
