# EDU-WEB-029 — Audit Report

Student course discovery and enrolment. Audit of the repository before any 029 code change. The live database was not accessed.

**Base:** `main` with EDU-WEB-028 finished but uncommitted. 029 builds on those changes.

## Verdict
Not blocked. Admin-created courses reach the public catalogue after publication (`admin-cms-seeded` browser test). Enrolment, the student dashboard and the lesson player already exist. Most of the work is filling gaps, plus fixing the data exposure below.

## Already built

| Brief item | State |
|---|---|
| `/courses`, `/student/explore` | Search, subject and difficulty filters, pagination, cards |
| `/courses/[courseId]` | Facts, description, learning outcomes, curriculum, tutor names, login-to-enrol |
| Enrolment (EDU-WEB-016) | Publication, published-content, duplicate and prerequisite checks on the server; cancel; history |
| `/student/courses` (016/017) | All, In progress, Completed, Not started; recently accessed sort; progress; continue learning |
| Lesson access (018) | Enrolment required, except preview lessons |
| Public tutor API | Search, profile by slug, services; published and verified tutors only |

Payment: **none exists** in the enrolment flow, so there is no restriction to preserve or bypass.

## Security and correctness findings

| # | Severity | Finding |
|---|---|---|
| F1 | High | `GET /courses/:id/content` and `GET /lessons/:id` are public and return whole resource records on preview lessons to anyone: storage key, checksum, owner user ID, and resources marked tutor-only, admin-only or enrolled-only. |
| F2 | High | Lesson delivery returns tutor-only and admin-only resources to enrolled students, with a signed link for stored files. The web app hides them, the API does not. |
| F3 | Low | The public content tree exposes internal creator user IDs on the version, modules and lessons. |
| F4 | Medium | The tutor search index is cached until a tutor's own profile changes, so a course assigned by an administrator does not show its tutor until the API restarts. |
| F5 | Low | `tutorId` is accepted by the catalogue API and ignored. |

F1 and F2 exist in the deployed code.

## Gaps against the brief

| Item | State |
|---|---|
| Filters: education level, language, tutor | API supports level and language; no screen controls. Tutor filter not implemented (F5). |
| Sorting | Newest only, no control |
| Tutor names on public cards | Missing |
| Public tutor profile page and links | No page; `/tutors` cards do not link |
| Curriculum preview lessons | Not marked, content not readable |
| Prerequisites shown before enrolling | No |
| Enrol from the public course page | Sends the student to a second page |
| Student course page tutor | Always "Not available" |

## Not supported by existing data (will not be invented)
Course images and preview videos, ratings and reviews of courses, "popular"/"best seller" badges, public enrolment counts, wishlist, certificate promise on the course page, price. The mockup shows these; each needs data or a policy that does not exist. Tutor photos are stored as private references and are not public.

## Plan (no database change)
1. Fix F1–F5, with database tests written first.
2. Catalogue: level, language, tutor filters; sort by newest, title or duration; tutor names.
3. Course page: prerequisites, free preview, tutor summary with profile link, enrol in place, fuller confirmation.
4. Public tutor profile page.
5. Student course page: show the tutor.
