# EDU-WEB-029 — Implementation Report

Student course discovery and enrolment, built on the existing catalogue, enrolment (EDU-WEB-016), dashboard (017), lesson player (018) and course management (028). **No database change, no new dependency, no new storage or payment.** Uncommitted.

## Features

| Area | Added |
|---|---|
| `/courses` and `/student/explore` | Academic level, language and tutor filters; sort by newest, title or shortest; one shared filter bar; tutor names and "Enrolled" mark on public cards |
| Course page | Language name, required earlier courses, "Free preview" mark with readable preview text, tutor summary (subjects, services, delivery, languages, experience) with profile link |
| Enrolment | A signed-in student enrols on the public course page; the confirmation summarises the course and offers "Continue browsing" |
| `/tutors/[slug]` (new) | Public profile: expertise, services, qualifications where the tutor shows them, and published courses |
| `/tutors` | Names link to profiles |
| Student course page | Shows the tutor instead of "Not available" |

Already present and unchanged: `/student/courses` (All, In progress, Completed, Not started, recently accessed, progress, continue learning) and the enrolment rules.

## API changes

| Endpoint | Change |
|---|---|
| `GET /courses/catalogue` | `tutorId` now filters; new `sort` (`newest`, `title`, `shortest`); response adds `languages` |
| `GET /courses/:id` | Adds `prerequisites` (title only when that course is published) |
| `GET /courses/:id/content`, `GET /lessons/:id` | Learners and visitors get only material meant for them, without internal fields |
| `GET /learning/lessons/:id` and `/resources` | Same rule for enrolled students |
| `GET /discovery/tutors/search` | Cache expires after 60 seconds |
| `GET /discovery/tutors/:slug` | Also accepts the tutor ID when no web address is set |

No endpoint was added or removed. Database changes: none.

## Files
- API: `learning-content/learner-view.ts` (new), `learning-content.service.ts`, `.repository.ts`, `dto`, `interfaces`, in-memory repository; `learning-delivery.service.ts`; `tutor-discovery.service.ts`; `course-discovery.db.spec.ts` (new).
- Web: `components/discovery/filters.tsx`, `tutor-summary.tsx`, `components/tutor-profile.tsx`, `app/(public)/tutors/[slug]/page.tsx` (new); `discovery/catalogue.tsx`, `discovery/details.tsx`, `public-courses.tsx`, `catalogue.tsx`, `lib/discovery.ts`, student course page.
- Tests: `tests/discovery.test.ts`, `e2e/discovery.spec.ts`, `e2e/discovery-seeded.spec.ts`.

The working tree also holds EDU-WEB-028, and some files carry both sprints (`learning-content.service.ts`, `.repository.ts`, interfaces).

## Not built, because no data supports it
Course images and preview video, course ratings and reviews, "popular" and "best seller" marks, popularity sort, public enrolment numbers, wishlist, price, certificate promise, tutor photos. All appear in the mockup; each needs data, storage or a policy decision.

## Release
No migration for 029. It depends on 028's API, so release API and web together.
