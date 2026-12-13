# EDU-WEB-016 Audit Report: Student Enrolment & Course Registration

State of the code before this sprint's changes.

## Preconditions

| Check | Result |
|---|---|
| EDU-WEB-015 status | **PASS WITH LIMITATIONS**, not a clean PASS. The sprint was delivered and EDU-WEB-016 was then issued, which was taken as the go-ahead. |
| EDU-WEB-015 reports | Read: `docs/EDU-WEB-015-*-REPORT.md` (admin CMS) and `docs/frontend/EDU-WEB-015-DISCOVERY-*-REPORT.md` (course discovery). |
| Open defect carried over | A tutor can claim another course ID and then read and edit its draft. Not fixed: it has not been approved. |

## What already existed

**Models** (no new ones needed)

- `student_course_enrolments`: status `PENDING`, `ACTIVE`, `COMPLETED`, `DROPPED`; source `INSTITUTION`, `DIRECT`, `ADMIN`; no unique index on (student, course).
- Courses, course versions, prerequisites, tutor profiles and their course links.

**APIs**

- `POST /enrolments/courses`, `GET /enrolments/me/courses`, `GET /enrolments/:id`.
- `/admin/enrolments` covers academic-level enrolment only, not course enrolment.
- The validator already refused non-published courses and checked prerequisites and account status.

**Web**

- Enrol button with confirmation on the course page (EDU-WEB-015).
- `/student/courses` with progress, search, filter, sort and Continue Learning.
- Log-in redirect that returns to the intended page.
- Lesson pages, so "Continue Learning" is legitimate.

## Gaps found

| # | Gap | Addressed |
|---|---|---|
| 1 | `POST /enrolments/courses` had no role restriction: tutors and parents could enrol | Yes |
| 2 | A completed course could be enrolled in again | Yes |
| 3 | Duplicate check was not safe against simultaneous requests | Yes |
| 4 | A course with no published version could be enrolled in but never appeared in My Courses | Yes |
| 5 | No way to cancel | Yes |
| 6 | No enrolment history; no enrolment date or tutor on My Courses | Yes |
| 7 | Admin saw a count of enrolments but no records | Yes |

## Existing lifecycle and what the sprint may use

- Registration creates an `ACTIVE`, `DIRECT` record. There is no approval step, so none was added.
- Nothing in the application sets a course enrolment to `PENDING` or `COMPLETED`. Both are displayed if present.
- `DROPPED` exists in the schema. Every reader of course enrolments filters by status, so a dropped record loses access without further changes.

## Cancellation rule

No documented business rule existed. The rule implemented, and open to Product Owner change: a student may cancel an enrolment they made themselves (`DIRECT`) that is `PENDING` or `ACTIVE`. Institution and administrator enrolments cannot be cancelled by the student. There is no time limit.
