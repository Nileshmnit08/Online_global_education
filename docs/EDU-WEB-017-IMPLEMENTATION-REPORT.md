# EDU-WEB-017 Implementation Report: Student Learning Dashboard

## Approach

The existing dashboard at `/student/dashboard` was extended. `/dashboard` redirects to it, so sign-in and role protection come from the existing student portal.

**No API, database or migration change.** The browser never sends a student ID: every record comes from an endpoint that reads the student from the access token.

## What the dashboard shows

| Block | Content | Source |
|---|---|---|
| Welcome | Name, academic level, today's date, My Courses and notifications buttons | Profile, `/students/me/dashboard` |
| Summary cards | Enrolled, In Progress, Completed, Overall Progress (plus the existing assignment, exam and class cards) | Enrolments, learning courses |
| Continue Learning | Two most recently opened courses, last learning date, last completed lesson | Learning courses, history, course outline |
| My Courses | Up to four courses: cover, title, description, tutor, enrolment date, status, progress, continue | Learning courses, enrolments, tutor search |
| Recent Activity | Lessons, submissions, evaluations, enrolments | Existing |
| Quick Links | My Courses, Course Catalogue, My Profile, Progress & Analytics | |

**How figures are counted**

- *Enrolled*: distinct courses held with an active or completed enrolment. Cancelled and pending ones are not counted.
- *In Progress* and *Completed*: from lesson progress, the same rule as the filters on My Courses.
- *Overall Progress*: completed required lessons over all required lessons. Shows "—" when there are none.

Student records refetch each time the dashboard is opened, and on return to the window once they are more than 30 seconds old. A failed source shows "—" or an error with retry, never a zero.

## Files changed (`apps/web`)

**New**

- `src/app/dashboard/page.tsx`
- `src/components/student/ContinueLearning.tsx`, `QuickLinks.tsx`
- `tests/dashboard.test.ts`, `e2e/dashboard.spec.ts`, `e2e/dashboard-seeded.spec.ts`

**Changed**

- `src/app/student/dashboard/page.tsx` (layout)
- `src/components/student/StudentWelcome.tsx`, `StudentOverviewCards.tsx`, `EnrolledCourses.tsx`, `RecentActivity.tsx`
- `src/components/course/CourseCard.tsx` (optional description)
- `src/app/student/courses/page.tsx`, `src/hooks/discovery.ts` (tutor names now shared)
- `src/lib/student.ts`

Nothing has been committed. The working tree also holds uncommitted work from EDU-WEB-014, 015 and 016.

## Screenshots

`docs/frontend/screenshots/edu-web-017-*` (empty and filled, desktop, tablet and mobile).

## Known limitations

1. The address changes from `/dashboard` to `/student/dashboard`.
2. No dedicated Learning History page exists; lesson history appears in Recent Activity only.
3. The history endpoint returns the last 50 events, and playback heartbeats could push an older completion out of it, hiding "Last completed lesson".
4. No course images exist; covers are coloured placeholders.
5. Tutor names come from a search returning at most 50 published tutors.
6. The API has no live-class data, and no history of progress over time.
7. An account with no profile name is greeted by its email address.
8. The dashboard makes several requests (one per course for subject and level details). A single summary endpoint would be worth considering if students hold many courses.
9. The tutor access hole reported in EDU-WEB-015 is still open. It should be fixed before deployment.
