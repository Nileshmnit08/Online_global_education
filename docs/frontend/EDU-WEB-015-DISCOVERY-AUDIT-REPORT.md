# EDU-WEB-015 — Audit Report: Course Discovery & Course Details

Audit date: 2026-12-13. Sources: the EDU-WEB-008 to 014 reports, the working tree, the web app and API source, and live probes against the built API on a throwaway PostgreSQL (no Supabase data touched).

## 1. Starting state

- Branch `main`. EDU-WEB-014 was uncommitted: 9 modified files and its new files. All were preserved; this sprint edited none of them.
- EDU-WEB-008 to 014 all closed as **NOT COMPLETE** because of backend gaps. Those gaps are tutor-side; the ones that reach this sprint are the self-declared tutor–course link (G1, EDU-WEB-009) and the missing thumbnail and category on course detail (B7, EDU-WEB-009).
- The EDU-WEB-014 report calls EDU-WEB-015 "Parent Portal". This sprint followed the EDU-WEB-015 specification (Course Discovery).

## 2. Existing course functionality

| Area | What existed |
|---|---|
| Public `/courses` | Grid of up to 24 courses. No search, filters, paging or detail page |
| `/student/courses`, `/[courseId]`, `…/curriculum`, `…/materials` | Enrolled courses only |
| `/student/learning/[contentId]` | Lesson player for enrolled students |
| Discovery, course detail for non-enrolled students, enrolment button | **None** |

Frontend conventions reused: `PortalGuard`, `useApi`, the central `api()` client, the `ui` components, sidebar `NAV`, TanStack Query, Tailwind tokens.

## 3. Prisma models relevant to discovery

| Model | Fields used (through the API) |
|---|---|
| `Course` | title, courseCode, description, subjectId, educationLevelId, difficultyLevel, estimatedDurationHours, languageCode, status |
| `Subject` | name, subjectCategory, isActive |
| `EducationLevel` | name |
| `CourseVersion`, `CourseModule`, `CourseLesson` | published version, module title and description, lesson title, type, duration, learningObjectives |
| `StudentCourseEnrolment` | courseId, status |
| `TutorProfile`, `TutorPublicProfileSetting`, `TutorSubjectExpertise`, `TutorLanguage` | public name, headline, biography, experience, languages, linked courses |

`Course` has **no price and no thumbnail** column. `Course` has no tutor relation; the only link is `TutorSubjectExpertise.courseId`.

## 4. API endpoints and authorization

| Endpoint | Access | Notes |
|---|---|---|
| `GET /courses/catalogue` | Public | `search, subjectId, educationLevelId, difficultyLevel, languageCode, status, page, limit≤100`. Also accepts `countryId, curriculumId, pathwayId, institutionId, tutorId` and **ignores them**. Unknown parameters → 400 |
| `GET /courses/:id` | Public | 400 bad id, 404 unknown, 403 unpublished |
| `GET /courses/:id/content` | Public | 404 when there is no published version. Non-enrolled callers get lesson titles and objectives |
| `GET /academic/subjects` | Public | paged, ≤100; returns `subjectCategory` |
| `GET /discovery/tutors/search?courseId=` | Public | published, approved tutors; `limit≤50`; records a search event |
| `GET /enrolments/me/courses` | Signed in | 401 anonymous |
| `POST /enrolments/courses` `{courseId}` | Signed in, **no role guard** | 201 `ACTIVE` immediately; 409 already enrolled; 400 unpublished or missing prerequisite |

Catalogue reading is public by design. "Unauthorized API access" therefore applies to the enrolment routes (401) and to unpublished courses.

## 5. Gaps against the specification

| Requirement | Finding | Decision |
|---|---|---|
| Category filter | No catalogue parameter | Not built. Category is shown on cards and detail, and groups the subject picker |
| Availability filter | No learner-meaningful parameter; only published courses are listed | Not built |
| Price and price range | No course price anywhere | Not built; detail says "Price: Not published" |
| Thumbnail | No field populated (`thumbnailUrl` is declared and never set) | Neutral icon panel |
| Tutor on catalogue items | Not in the catalogue response | Joined from one tutor-search request |
| Learning outcomes | No course-level field | Collected from lesson objectives |

No schema or backend change was made for any gap.

## 6. Security findings (confirmed by probe, **not fixed**)

| # | Severity | Finding | Suggested fix |
|---|---|---|---|
| **S1** | **High** | An **anonymous** caller can list draft courses: `GET /courses/catalogue?status=DRAFT` → 200 with title and description. Cause: `learning-content.repository.ts` line 39 uses the caller's `status` for non-administrators (`filter.status ?? 'PUBLISHED'`) | Ignore `status` unless the caller is an administrator |
| **S2** | **High** | No role guard on `POST /enrolments/courses`: a **parent** and a **tutor** account each received 201 and an `ACTIVE` student enrolment | `@Roles('STUDENT')` plus administrator roles as needed |
| S3 | Medium | Enrolment is accepted (201) for a published course with no published version; the course then never appears in the student's learning list | Require a published version |
| S4 | Medium | Existing G1: tutor–course links are self-declared, so "Tutors teaching this course" rests on the tutor's own claim (limited to published, approved profiles) | Admin-approved assignment |
| S5 | Low | From the code, not probed: `GET /courses/:id` allows a non-published course that still has a published version (for example archived) | Check `status` as well |

S1 and S2 are live in the API today, with or without this sprint's pages. The web app always sends `status=PUBLISHED` and sits behind the student role guard, but neither protects the API.

## 7. Performance notes (existing backend behaviour)

- The catalogue loads every version, module and lesson of each listed course to compute counts.
- The content tree queries per module, and per lesson for enrolled or public courses (an N+1 pattern).
- Tutor search builds its in-memory index with several queries per published tutor.

The web app makes a fixed number of requests per page, whatever the number of cards. The backend patterns above were not changed.
