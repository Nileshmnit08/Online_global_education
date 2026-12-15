# EDU-WEB-021 Tutor Dashboard: Security Report

Tested on disposable local PostgreSQL only. The live database was not accessed.

## Critical gate: PASS

A tutor cannot gain access to a course by supplying its ID. The course list, content writes, assessments, analytics and student records all use one rule (`tutor-course-access.ts`), with the tutor taken from the session.

## Required tests (`e2e/tutor-workspace-seeded.spec.ts`, real API)

| # | Requirement | Result |
|---|---|---|
| 1 | Tutor A opens assigned courses, including a group-assigned draft | 200 |
| 2 | Tutor A cannot read Tutor B's draft | 403/404 |
| 3 | Tutor A cannot create, rename, delete or submit B's draft content, or attach a quiz or exam | 403; content unchanged |
| 4 | Changing course ID or adding `tutorId` does not bypass | Refused |
| 5 | No session on tutor APIs | 401 |
| 6 | Student on tutor and course-management APIs | 403 |
| 7 | Tutor on admin operations | 403 |
| 8 | Tutor cannot reach an unrelated student, or an own student's other courses | 403; scoped |
| 9 | Status codes | 401 and 403 as above |
| 10 | Administrator can still open and edit courses | 200 |

## Fixed

1. Quizzes, exams and question banks were not scoped to the tutor's courses (high).
2. Any signed-in user could read any quiz by ID (high).
3. Tutor analytics included a student's records from other courses (medium, privacy).
4. Submit for review did not check ownership of modules, lessons or files (low).

These are fixed in the working tree only. **The live site keeps the old behaviour until this is deployed.**

## Student data

Tutors now see the student's name, enrolment date and lesson progress for their own courses. No email, phone, date of birth or photo is returned. Answer keys and unreleased results are not exposed by the new endpoints.

## Outstanding

- Review course assignments that tutors gave themselves before EDU-SECURITY-01 (query in that implementation report).
- A tutor can set the scan status of their own uploads.
- `npm audit`: 11 findings that predate this sprint (7 high, 4 moderate).
