# EDU-SECURITY-01 Audit Report: Tutor Authorization and Assignment File Security

**Date:** 13 December 2026. Defects were reproduced on a throwaway local PostgreSQL before any change. The live database was not inspected.

## Root cause

One function decides whether a tutor belongs to a course: `isTutorAssignedToCourse` (`learning-content.repository.ts`). It accepted either:

1. a `tutor_subject_expertise` row for the course, or
2. **any active `group_instructors` row, for any group.** The course was never checked.

Course editing, assignment management, marking, progress figures and file downloads all rely on it.

A second route fed rule 1: `POST /tutors/me/expertise` accepted a `courseId`, so a tutor could assign themselves to any course.

A third did not use the rule at all: attaching a file to your own assignment or lesson did not check whose file it was, and attaching shares it.

## Relationships

| Link | Meaning | Who can create it |
|---|---|---|
| `tutor_subject_expertise.course_id` | Tutor assigned to a course | Administrator (course admin); **the tutor themselves (defect)** |
| `group_instructors` → `academic_groups.course_id` | Tutor instructs a group that follows a course | Holders of `group.manage`; self-assignment refused |
| `group_subjects.instructor_id` + `course_id` | Tutor teaches a course within a group | Holders of `group.manage` |
| Assignment → `course_id`; submission → assignment | A submission belongs to its assignment's course | |

## Reproduced on the old build (`authz-probe.js`: 15 passed, 8 failed)

| Actor | Result on another course |
|---|---|
| Instructor of a course A group, on course B | Listed, opened, downloaded, **graded and returned** B's submissions; read the assignment |
| Instructor whose assignment ended in 2021 | Listed, opened, downloaded and returned |
| Tutor who added course B to their own expertise (201) | Listed, opened, downloaded and returned |
| Tutor attaching another person's file to their own handout | 201, then downloaded it (200) |
| The same through a lesson | 201, then 200 |
| Instructor of an unrelated group | Could edit a course's draft |

One further failure was a gap rather than a hole: a `group_subjects` instructor had no access to the course they teach.

## Tutor-facing endpoints reviewed

| Endpoints | Check | Result |
|---|---|---|
| `/assignments`: create, read, update, publish, cancel | Course rule | Fixed through the rule |
| `/assignments/:id/submissions[/:submissionId]` | Course rule; submission must belong to the assignment | Sound once the rule is fixed |
| `/assignments/submissions/:id/evaluate`, `/return` | Course rule, from the stored submission | Fixed through the rule |
| `GET /resources/:id` | File access rule (EDU-WEB-019-UPLOAD-01) | Sound once the rule is fixed |
| `/learning/tutor/courses/:id/progress` | Course rule | Fixed through the rule |
| Course, module and lesson editing | Course rule | Fixed through the rule |
| `POST /lessons/:id/resources`, assignment handouts | No file ownership check | Fixed |
| Tutor analytics | `tutor_subject_expertise` only | Fixed by closing self-assignment |
| Examinations: evaluations and results | Exam creator or administrator | No cross-tutor access to submissions found (code only) |

## Upload fixes already in the working tree

Re-verified: see the test report. No further defect found in the six listed items.

## Observed, not verified, not changed

- A tutor can create a quiz or examination naming any course, and include any question ID.
- `resources/upload/complete` (tutor uploads) trusts the browser's scan result for the tutor's own file.
