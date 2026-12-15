# EDU-WEB-022 Admin Academic Management: Implementation Report

**Status: PASS WITH LIMITATIONS.** Not committed, pushed or deployed. No database migration.

## Existing functionality reused

| Need | Existing piece used |
|---|---|
| Course list, search, edit, curriculum, tutor assignment | Course Management (`/admin/courses`) |
| Approve or reject submitted content | Courses & Content (`/admin/content`) |
| Certificate search, filters, revoke with reason, history | `/admin/certificates` (EDU-WEB-020) |
| Suspend or reactivate an account | `PATCH /admin/users/:id/status` |
| Course, student and tutor totals on the dashboard | existing course summary |

No new approval state, enrolment action or publication rule was introduced.

## New API (read-only)

Base `/api/v1/admin/oversight`, roles `SUPER_ADMIN` and `PLATFORM_ADMIN`.

| Route | Returns |
|---|---|
| `GET summary` | totals, recent registrations, enrolments, courses and course activity, pending work |
| `GET students`, `students/:studentId` | paged search (name or email, enrolment status); courses, progress, assignments, examinations, certificates |
| `GET tutors`, `tutors/:userId` | paged search and filters; profile and courses, showing direct or group assignment |
| `GET courses/:courseId/tutors` | everyone who can teach the course, and pending reviews |
| `GET enrolments`, `enrolments/:enrolmentId/history` | paged search and status filter; enrolment history and audit entries |
| `GET performance` | per-course completion, progress, assignment and examination totals |

## Screens

- Dashboard: adds Active Enrollments, Completed Courses, Pending Assignment Reviews, recent registrations, recent enrolments and academic activity.
- New: Students, student detail, Tutors, tutor detail, Enrolments (with history), Academic Performance.
- Course page: new "Tutors with access" card with a link to a pending review.
- Navigation: Students, Tutors and Enrolments added; the "Assessments" placeholder is replaced by Academic Performance.
- Tutor suspension asks for a reason and a confirmation, and is offered only to a super administrator.

## Changes to existing behaviour

1. An account can no longer change its own status, and only a super administrator can change a super administrator's status.
2. Approve and Reject in content review now ask for confirmation.
3. Data tables no longer let hidden screen-reader text widen the page on a phone (`components/ui.tsx`).

## Files

Created:
- `services/api/src/modules/academic-oversight/` (module, service, DTOs, rules, two spec files)
- `apps/web/src/components/admin-academic/` (`shared.tsx`, `people.tsx`, `records.tsx`)
- `apps/web/src/lib/oversight.ts`, `apps/web/tests/oversight.test.ts`
- `apps/web/src/app/admin/{students,students/[studentId],tutors,tutors/[tutorId],enrolments,performance}/page.tsx`
- `apps/web/e2e/admin-oversight-seeded.spec.ts`

Modified:
- `services/api/src/app.module.ts`, `modules/users/users.service.ts`, `modules/users/tests/users.service.spec.ts`
- `apps/web/src/app/admin/dashboard/page.tsx`, `admin/[section]/page.tsx`, `admin/courses/[courseId]/page.tsx`
- `apps/web/src/lib/nav.ts`, `components/ui.tsx`, `e2e/mocked.spec.ts` (empty responses for the new endpoints)
- `apps/admin-web/src/components/learning/AdminLearningContentConsole.tsx`

## Database changes

None made and none proposed for this sprint.

## Known limitations

- **Progress can differ between portals.** Admin screens show the stored progress record; the tutor workspace recounts completed lessons. Seeded test data shows a case reading "100%, In progress".
- **Tutor assignment** is possible only on draft courses, through the existing course editor. Group assignments are changed through the academic group. The course editor itself still lists only directly assigned tutors.
- **No administrator enrolment changes** from these screens.
- **Permission-based admin APIs** (account status, groups, calendar, academic master data) work only for `SUPER_ADMIN`, because no migration grants permissions to roles.
- **Performance** is computed over all records on each request and is not paged. It will need aggregation if volumes grow.
- **Pending assignment reviews** and performance are totals; evaluation itself stays with tutors.
- Error states and the new content-review confirmation have no dedicated browser test.
- EDU-WEB-020 and 021 are also still uncommitted. Migration `0031` is not applied to the live database, and whether `0030` is applied there is unverified.
