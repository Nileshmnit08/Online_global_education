# EDU-WEB-034 — Implementation: Courses Page Connectivity

Date: 2026-12-15. Local changes only. No commit, push, deployment, database change or environment variable change.

## 1. Fix

| File | Change |
|---|---|
| `apps/web/src/lib/apiUrl.ts` | Fallback API address is now `https://online-global-education-api.vercel.app` |
| `services/api/src/modules/learning-content/learning-content.repository.ts` | Catalogue and course queries read only the lesson column they use, so a lesson with no author no longer causes a 500 |
| `apps/web/src/components/public-courses.tsx` | Empty message is now "No courses are available yet" |

Loading, error and "Try again" already behaved as your brief asks; they are now covered by tests. No mock or fallback course data was added. Visibility and sign-in rules are unchanged: visitors still receive published courses only.

**Tests added:** `apps/web/e2e/public-courses.spec.ts`, `apps/web/tests/apiUrl.live.test.ts` (opt-in, read-only), `services/api/src/modules/learning-content/tests/catalogue-listing.db.spec.ts`. One wording assertion updated in `apps/web/e2e/admin-cms.spec.ts`.

## 2. Effect to know about

A preview deployment without its own `API_URL` will now reach the **live API and live data**. That was the intent of the fallback, but while the address was dead it could not happen. Do not create test records on a preview.

**Optional configuration change, not made:** if previews should not touch live data, set `API_URL` for Vercel's Preview environment of the web project to a separate test API. No test API exists today.

No production configuration change is needed for the fix itself.

## 3. Releasing it

The fix is three small edits. `learning-content.repository.ts` and `public-courses.tsx` also hold unreleased EDU-WEB-029 work in this working tree, so a release of this fix alone should apply only these edits on top of `main`.

The first edit is enough to clear your error. It reaches a deployment only when that deployment is built from code containing it.

## 4. Not changed

- The fallback is still a fixed address. If the API project is renamed, set `API_URL` or update it; the opt-in check detects a dead one.
- `created_by` is still required in the data model while the database allows it to be empty. A lesson with no author can still fail the **course content** view; only listing and course details were fixed.
