# EDU-WEB-021 Tutor Dashboard and Course Management: Audit Report

Date: 2026-12-14. Audited before changing code. The live database was not accessed.

## Critical security gate: a tutor claiming another tutor's course

| Route to access | Finding before this sprint | Now |
|---|---|---|
| Self-declaring expertise that names a course | Already closed by EDU-SECURITY-01: `POST /tutors/me/expertise` refuses any `courseId` | Unchanged, covered by `tutors.service.spec.ts` |
| Changing a course, module or lesson ID on content writes | Passed: the course is derived from the stored record and assignment is checked | Verified against a real database (seeded test, case 3) |
| Quizzes, examinations and question banks | **Open.** A tutor could create them for any course, and `GET /quizzes/:quizId` had no role rule, so any signed-in user, students included, could read any quiz | Fixed |
| Student analytics | **Leak.** A tutor's view of their own student included that student's progress and results from courses the tutor does not teach | Fixed |
| Submit for review (module, lesson, file) | **Open, narrow.** No ownership check. A tutor could file a pending review against another tutor's content, which could stop a real approval taking effect. No read or edit access | Fixed |

Existing tutor-scope tests were run against the old assessment code first: 5 failed, reproducing the holes.

The gate passes after these fixes. See the security report.

## Existing capability

| Area | Found |
|---|---|
| Authentication and roles | JWT with global role guards; roles `TUTOR` and `TEACHER` |
| Course assignment | Admin-set expertise naming a course, an active group-instructor assignment, or a subject-instructor entry |
| Tutor web portal | Dashboard, courses (search, subject, level, status, sort), course overview, curriculum, materials, students, assignments, evaluations, performance, reviews, availability, profile, settings |
| Course management | Modules, lessons and materials on draft versions; submit a version for review |
| Profile and settings | Already backend-loaded and complete for this scope; reused unchanged |
| Admin course management (EDU-WEB-015) | Title, description and metadata are editable by super and platform administrators only |

## Gaps found

1. The web took a tutor's course list from expertise only, so **courses assigned through a group were missing**.
2. No API gave a tutor their students' names, enrolment dates or per-course completion.
3. No published or draft counts, recent enrolments or quick actions on the dashboard.
4. "Last updated" showed "Not recorded".

## Not supported by the platform

Class scheduling and attendance records, thumbnails, and tutor editing of course title, description or metadata. None was invented. Letting tutors edit course details is a permission change and needs your approval.

## Status reports for 019 and 020

EDU-WEB-019 and EDU-WEB-020 are PASS WITH LIMITATIONS. Migrations 0030 (live state unverified) and 0031 (not applied) remain your actions.
