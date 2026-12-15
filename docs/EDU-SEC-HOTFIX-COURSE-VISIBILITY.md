# Security hotfix: unpublished courses were publicly listed

Date: 14 December 2026. Not pushed or deployed.

## Problem

| # | Severity | Problem |
|---|---|---|
| 1 | High | `GET /api/v1/academic/courses` needs no sign-in and had no status filter. It returned every course record, including drafts and archived courses. |
| 2 | Low | `GET /api/v1/modules/:moduleId/lessons` checked the content version but not the course. A signed-in user who knew a module ID could list the lessons of an unpublished or archived course. |

## Fix

| File | Change |
|---|---|
| `academic/academic.repository.ts` | The public list returns only `PUBLISHED` courses, whatever the query says. Staff read all statuses at `/admin/courses` (Super Admin and Platform Admin). |
| `learning-content/learning-content.service.ts` | Listing a module's lessons now applies the same course access rule as opening the course. |
| `course-admin/tests/course-visibility.db.spec.ts` | 4 new tests on the real schema. |

No database change. No screen in `apps/web` calls the public list.

## Other course endpoints checked

| Endpoint | Result |
|---|---|
| `GET /academic/courses/:id/structure` | Already refuses unpublished courses |
| `GET /courses/catalogue` | Already published only; the status filter is honoured for administrators only |
| `GET /courses/:id`, `/content`, `/modules`, `/versions` | Already refuse unpublished courses, except to administrators, the assigned tutor and enrolled students |
| `GET /lessons/:id` | Same |
| `GET /academic/available-subjects`, academic calendar | Return no courses |
| Public tutor profiles and services | May carry a course ID, no course content; the ID opens nothing above |

## Tests

- Database tests: 10 suites, 71 passed, including the 4 new ones.
- With the two fixes removed, 2 of the 4 new tests fail; restored, they pass. The other 2 cover rules that already held.
- Covered: visitor, student, unrelated tutor and administrator against published, draft and archived courses.

## Deployed system

Read-only request to `https://online-global-education-web.vercel.app/api/v1/academic/courses` on 14 December 2026: status 200, **0 courses**. No course record is exposed at this moment. The flaw is still deployed: a draft created there would be publicly listed until this fix is released.

## Commit

Local commit `230d98b` on `main`, not pushed. At that commit alone: API and web type checks, API tests and web unit tests passed.
