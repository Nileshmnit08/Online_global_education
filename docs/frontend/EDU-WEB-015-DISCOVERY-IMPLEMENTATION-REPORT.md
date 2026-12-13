# EDU-WEB-015 — Implementation Report: Course Discovery & Course Details

**Status: PASS WITH LIMITATIONS.** Signed-in students can browse, search, filter, page through and open published courses on real backend data, and enrol through the existing endpoint. Category, availability and price filters, course price and thumbnails are not possible with the current backend. Two high-severity backend authorization defects were found and need a decision before production (audit report S1, S2). Nothing is committed, pushed or deployed.

## 1. Routes

| Route | Content |
|---|---|
| `/student/explore` | Catalogue: responsive cards, debounced search with clear, subject and difficulty filters, server-side paging (12 per page). Filters are kept in the address bar |
| `/student/explore/[courseId]` | Facts, overview, learning outcomes, curriculum, tutors, enrolment status and action; back link keeps the search |

"Explore Courses" is a new student sidebar entry. The empty "My Courses" page now links here (it linked to the public `/courses` page). The public `/courses` page is unchanged.

**Cards show:** title, description, category and subject, tutor name (where one is published), difficulty, duration, academic level, lesson count, "Enrolled" badge.

**Enrolment:** offered only for a published course with a published version, when the student is not already enrolled and their enrolment status has loaded. It asks for confirmation. A missing prerequisite is explained and linked.

> **Product decision to check:** the existing endpoint enrols **immediately as ACTIVE, with no payment or approval**. This sprint puts a button on that behaviour. If courses are to be paid or approved, remove the button until the backend supports it.

**States:** loading skeleton, empty catalogue, no results, page past the end, API failure with retry, unavailable course (400/403/404, no pointless retry), signed-out and wrong-role redirects, subject list failure, unknown enrolment status.

## 2. Files changed by this sprint

Created:

| File | Lines |
|---|---|
| `apps/web/src/lib/discovery.ts` | 132 |
| `apps/web/src/hooks/discovery.ts` | 57 |
| `apps/web/src/components/discovery/catalogue.tsx` | 186 |
| `apps/web/src/components/discovery/details.tsx` | 194 |
| `apps/web/src/app/student/explore/page.tsx` | 7 |
| `apps/web/src/app/student/explore/[courseId]/page.tsx` | 11 |
| `apps/web/tests/discovery.test.ts` | 70 |
| `apps/web/e2e/discovery.spec.ts` | 238 |
| `apps/web/e2e/discovery-seeded.spec.ts` | 117 |

Line counts are as first written; `catalogue.tsx` gained a few lines in a later fix.

Also: 12 screenshots `docs/frontend/screenshots/edu-web-015-*.png` and the three `docs/EDU-WEB-015-*.md` reports.

Modified:

| File | Change |
|---|---|
| `apps/web/src/lib/nav.ts` | "Explore Courses" entry and its icon |
| `apps/web/src/app/student/courses/page.tsx` | Empty-state link now points to `/student/explore` |

## 3. Reuse

- **Endpoints:** `GET /courses/catalogue`, `GET /courses/:id`, `GET /courses/:id/content`, `GET /academic/subjects`, `GET /discovery/tutors/search`, `GET /enrolments/me/courses`, `POST /enrolments/courses`. No new or changed endpoints.
- **Prisma models and fields:** audit report section 3. Read through the API only.
- **Components:** `PortalGuard`, `useApi`, `useCourseEnrolments`, `api`/`ApiError`, `Card`, `Button`, `Badge`, `EmptyState`, `ErrorState`, `LoadingState`.

**Database changes:** none. **Dependency changes:** none. **Backend changes:** none.

## 4. Known limitations and deferred requirements

1. No **category filter**: the catalogue has no parameter for it. Filtering only the current page in the browser would give wrong results.
2. No **availability filter**: every listed course is published.
3. No **price or price filter**: courses have no price.
4. No **thumbnails**: the API never sends one.
5. **Tutor names** come from one request capped at 50 published tutors; beyond that some cards would omit the name. The course page asks per course. Each request records a search event in the backend.
6. The tutor–course link is **self-declared** (S4).
7. **Learning outcomes** are the objectives on lessons. Objectives in the admin chapter structure are not merged in.
8. The subject picker loads at most **100 subjects**.
9. No sorting (the API orders newest first), no unenrol, no language or academic-level filter (not requested).
10. A published course with no published version still appears in the catalogue, marked as not open.

## 5. Git diff summary

This sprint: 2 tracked files modified (3 lines added, 3 removed in total) and the new files above. The other 9 modified files in `git diff` (`apps/web/e2e/tutor-seeded.spec.ts`, `tutor/notifications/page.tsx`, `tutor/profile/page.tsx`, `components/account/{notifications,settings}.tsx`, `components/tutor/profile.tsx`, `hooks/tutor.ts`, `lib/{account,tutor}.ts`) are EDU-WEB-014's uncommitted work, untouched.

## 6. Definition of done

- [x] Course catalogue works with real backend data
- [x] Search works
- [x] Filters work, for the ones the backend supports (subject, difficulty)
- [x] Course detail page works
- [x] Authentication preserved
- [x] Authorization preserved: nothing weakened. **The API itself has defects S1 and S2**
- [x] Responsive layouts verified
- [x] Loading, empty and error states work
- [x] EDU-WEB-014 functionality intact (see test report for how it was run)
- [x] Tests and production build pass
- [x] Three reports created
- [x] Final Git diff reviewed

## 7. Next steps (not started)

A short backend fix for S1, S2 and S3 is the recommended next piece of work. EDU-WEB-016 has not been started.
