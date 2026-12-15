# EDU-WEB-017 Audit Report: Student Learning Dashboard

State of the code before this sprint's changes.

## Pre-sprint gate

| Check | Result |
|---|---|
| EDU-WEB-016 reports | Present. Status **PASS WITH LIMITATIONS** (13 December 2026) |
| Enrolment APIs working | Yes: 35 of 35 checks against a real API and throwaway database |
| Student authentication and roles | Yes: covered by the same checks and the account suites |
| Open defect carried over | A tutor can claim a course ID and edit its draft (from EDU-WEB-015). Not part of the student dashboard; not fixed, not approved |

The gate is met. No blocker.

## What already existed

A student dashboard at `/student/dashboard` (not `/dashboard`):

- Welcome with profile name and academic level, notifications button
- Cards: enrolled courses, overall progress, pending assignments, upcoming exams, live classes (unavailable)
- My Courses (first four), Recent Activity, assignments, exams, live classes, subject progress

**Data**: enrolments, courses, published versions, lesson progress, learning events, notifications and tutor profiles all have existing models.

**APIs**, all taking the student from the access token:

| Need | Endpoint |
|---|---|
| Name, academic level | `/users/me/profile`, `/students/me/dashboard` |
| Enrolments, dates, status | `/enrolments/me/courses` |
| Courses, progress, last accessed | `/learning/courses` |
| Lesson events | `/learning/history` |
| Lesson titles | `/learning/courses/:id/outline` |
| Tutor names | `/discovery/tutors/search` (public) |
| Resume a lesson | `/learning/courses/:id/continue` |

## Gaps

| Requirement | Missing |
|---|---|
| `/dashboard` address | Route |
| Welcome | Current date, My Courses shortcut |
| Summary cards | In Progress, Completed |
| Course cards | Thumbnail, description, tutor, enrolment date on the dashboard |
| Recent activity | Recently accessed courses, last completed lesson, last learning date |
| Quick navigation | Dedicated block |

## Decisions

- **Extend the existing dashboard**; `/dashboard` redirects to it.
- **No new API and no database change.** The suggested `/api/student/*` endpoints would duplicate the ones above.
- **Lesson tracking exists**, so progress and "Continue Learning" are legitimate.
- **No dedicated Learning History page exists.** Quick links point to Progress & Analytics under its own name.
- The reference screenshot is used for layout only. Its header search and support box have nothing behind them and are left out.
- Assignment, exam and live-class blocks already on the dashboard are kept unchanged; this sprint adds nothing to them.
