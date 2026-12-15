# EDU-CATALOG-001 — Schema Audit

Phase 1, read-only. Sources: `schema.prisma`, the SQL migrations, columns read from a throwaway database built from migrations 0001–0033, the API code, and public GET requests to the live API on 2026-12-14. The live database itself was not queried, so drift between it and the migrations is not ruled out.

## Live reference data (public API)

| Data | Count |
|---|---|
| Subjects | 0 |
| Education levels, grades | 0 |
| Education systems, curricula | 0 |
| Countries | 1 (India in the migrations) |
| Pathways | 3: `SCHOOL_STD`, `VET_PRO`, `DAIRY_PRO` |
| Published courses | 0 |

Draft courses are not visible publicly, so their number is unknown. With no subjects, admin-created courses are unlikely to exist.

## What exists and can be reused

| Need | Existing | Note |
|---|---|---|
| Parent course | `courses` | `slug` and `course_code` are unique; starts as `DRAFT` |
| Category | `subjects.subject_category` | A separate `course_categories` table exists in SQL but the application does not use it |
| Versions, modules, lessons | `course_versions`, `course_modules`, `course_lessons` | |
| Assessments | Assignments, quizzes, examinations | |
| Publication | Admin publish with readiness checks | Needs description, subject, level, a module, and content in every lesson |
| Enrolment | `POST /api/v1/enrolments/courses` | Published courses only; only `REQUIRED` prerequisites block |
| Tutor to course | `tutor_subject_expertise.course_id` | Only an administrator can set it |
| Permissions | Role guards in the API | Tutors edit only courses assigned to them |

## Missing or broken

| # | Finding |
|---|---|
| S1 | **Curricula cannot be created.** `education_systems.vertical_id` is required in the database, unknown to the application, and `education_verticals` is empty. Confirmed by test. |
| S2 | **One grade per education level** (unique constraint on `grades.education_level_id`). Confirmed by test. |
| S3 | **No curriculum offering.** `courses` has no parent link. `course_curricula` exists but requires `curriculum_version_id`, is not used by the application, and has no verification status, source or examination pathway. |
| S4 | **One education level per course**, so grade ranges cannot be stored. |
| S5 | **No columns** for objectives, outcomes or market on a course. |
| S6 | **Tutors cannot request a course.** Admin approval is per tutor, and course assignment is made directly by an administrator. |
| S7 | **No school availability.** `courses.institution_id` allows one owner only and the application does not use it. There is no institution-to-course link. |
| S8 | The catalogue API accepts `countryId` but returns no country or curriculum data, so students cannot browse by country or curriculum. |
| S9 | Row level security is off on the academic tables in the migrations. The API does not depend on it, but check in Supabase's Security Advisor whether the public Data API can read or write them. |

## Duplicates

No existing published course or subject to duplicate. Within the proposed 24, these overlap and need distinct syllabi before content is written:

- 17 Cybersecurity & Digital Safety and 23 Digital Citizenship & Online Safety.
- 11 AI Literacy, 12 AI & Computational Thinking and 13 AI Foundations (separated by grade band).
- 2 Advanced Mathematics & Algebra and 4 Calculus & Advanced Mathematics (the titles read alike).
