# EDU-WEB-021 Tutor Dashboard and Course Management: Implementation Report

No database migration, schema change, new dependency or new storage. Nothing committed or deployed.

## Features

- **Dashboard:** assigned, published and draft course counts; total students; pending evaluations; recent student enrolments; course update dates; quick actions. Classes show "—" because no class records exist.
- **My Courses:** now lists every assigned course, including group-assigned ones, with "Last updated". Search and filters are unchanged.
- **Students:** name, courses, enrolment date, lesson progress and completion status; search by name; the course Students tab and student profile show the same. No contact details.
- **Course management, assignment review, profile:** existing screens reused.

## API

New, read-only, `TUTOR` and `TEACHER` only, tutor taken from the session:

| Endpoint | Returns |
|---|---|
| `GET /api/v1/tutors/me/courses` | course ID, title, status, updated date, enrolled count |
| `GET /api/v1/tutors/me/students` | one row per student and course: ID, name, course, enrolment date, lessons done and required, completion status |

Changed behaviour (tightened access):

- Tutors must name a course they teach when creating an examination; targets are limited to that course or its enrolled students.
- Question banks and quizzes are limited to the tutor's courses; only administrators create platform-wide banks.
- Reading a quiz or examination needs a staff role and, for tutors, assignment to it.
- Tutor analytics cover the tutor's courses only; course analytics for an unassigned course returns 403.
- Submit for review checks ownership for modules, lessons and files.

Reused: courses, content, analytics, assignments, profile and notification endpoints.

## Files

API (new):
- `modules/tutor-workspace/` (service, module, database test)
- `modules/learning-content/tutor-course-access.ts` (single definition of "a tutor's courses")
- `modules/assessments/tests/tutor-scope.spec.ts`

API (changed):
- `app.module.ts`
- `modules/assessments/`: controller, service, three test files
- `modules/learning-analytics/`: repository, service, interface, in-memory repository, test
- `modules/learning-content/`: repository, service, `learning-content.service.spec.ts`, `tutor-access.db.spec.ts`
- `tests/edu036-phase6-e2e.spec.ts`

Web (changed):
- `hooks/tutor.ts`, `hooks/students.ts`, `lib/tutor.ts`, `lib/students.ts`
- `components/tutor/`: `dashboard.tsx`, `lists.tsx`, `course/overview.tsx`, `course/shared.tsx`, `students/roster.tsx`, `students/detail.tsx`

Web tests: `e2e/tutor-workspace-seeded.spec.ts` (new); `mocked`, `tutor-students`, `tutor-reviews`, `tutor-seeded`, `tutor-courses-seeded`, `tutor-students-seeded` specs updated.

The working tree also holds uncommitted EDU-WEB-020 changes (including `app.module.ts`), so commit them together or separate them by hunk.

## Known limitations

- Pending evaluations, assignment review screens and the activity list still identify students by short ID.
- Tutors cannot edit course title, description or metadata.
- There is no web screen for tutors to create quizzes or examinations.
- Course assignments that tutors gave themselves before EDU-SECURITY-01 still grant access on live until reviewed (query in the EDU-SECURITY-01 implementation report).
- A tutor can still set the scan status of their own uploads (known from earlier sprints).
- The student list is not paginated.
