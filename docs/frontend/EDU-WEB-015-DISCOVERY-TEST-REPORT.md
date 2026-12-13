# EDU-WEB-015 — Test Report

Run on 2026-12-13, Windows 11, Node 24, Microsoft Edge through Playwright. Real-API runs used the built API on a throwaway embedded PostgreSQL built from `infra/database/migrations`. No Supabase data was touched.

## 1. Static checks and build

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Vitest | 276 passed (17 files), of which 9 are new in `tests/discovery.test.ts` |
| `next build` | compiled; `/student/explore` and `/student/explore/[courseId]` present |

## 2. Browser tests

| Suite | Result | Code under test |
|---|---|---|
| Full mocked run (all specs) | 429 passed, 92 skipped (seeded suites), 0 failed | before the last fix (note below) |
| `discovery.spec.ts` + `mocked.spec.ts` | 242 passed, 0 failed (20 of them discovery) | final |
| `discovery-seeded.spec.ts` (real API) | 5 of 5 | final |
| `tutor-account-seeded` (EDU-WEB-014) | 9 of 9, **over two steps** (note below) | before the last fix |
| `tutor-seeded` | 9 of 9 | before the last fix |
| `student-seeded` | 7 of 7 | before the last fix |
| `account-seeded` | 9 of 9 | before the last fix |

**Last fix:** the catalogue now updates the address bar with `history.replaceState` instead of the Next router, so a slow navigation cannot overwrite text being typed. It touches only `components/discovery/catalogue.tsx`, which the other suites do not use.

**`tutor-account-seeded`:** in the full run 7 passed, test 8 failed twice with "We could not check your session" (the API's limit on session refresh after seven sign-ins) and test 9 did not run. Tests 8 and 9 then passed when run alone. EDU-WEB-014 recorded the same behaviour.

**One failure during development:** a discovery test expected one card after clearing a search; the page correctly showed the two cached unfiltered results. The test was corrected.

**Not run:** `analytics-seeded`, `exam-seeded`, `real-api`, and the tutor courses, evaluation, reviews, schedule and students seeded suites (their pages were not changed), and the API's Jest tests (no backend change).

## 3. Required test items

| # | Item | Evidence | Result |
|---|---|---|---|
| 1 | Catalogue loading | skeleton, cards, fields, one tutor and one subject request; 17 real courses | Pass |
| 2 | Search | one request after typing pauses; clear; no results; description keyword on the real database | Pass |
| 3 | Individual filters | subject, difficulty (mocked parameters and real results) | Pass |
| 4 | Combined filters | subject + difficulty + search → 6 real courses | Pass |
| 5 | Pagination | 12 + 5 real courses; reset to page 1 on filter change; page past the end | Pass |
| 6 | Detail navigation | card click, back link keeps filters, content from the real API | Pass |
| 7 | Invalid course id | 400, 403, 404 mocked; draft, unknown and malformed on the real API | Pass |
| 8 | Unauthorized access | enrolment routes 401; signed-out and tutor redirected | Pass for these; **see defects below** |
| 9 | API failure and retry | catalogue and course | Pass |
| 10 | Responsive | no sideways overflow at 360, 768, 1440 (mocked) and 390, 768 (real) | Pass |
| 11 | EDU-WEB-014 regression | section 2 | Pass, with the note above |
| 12 | Production build | section 1 | Pass |

Also tested: enrolment confirm and cancel, real enrolment then "Go to course", refused enrolment with prerequisite link, course without a published version, unknown enrolment status.

## 4. API probe: backend defects (not covered by passing tests)

| Call | Expected | Actual |
|---|---|---|
| Anonymous `GET /courses/catalogue?status=DRAFT` | no drafts | **200, lists the draft course** |
| Parent `POST /enrolments/courses` | 403 | **201 ACTIVE** |
| Tutor `POST /enrolments/courses` | 403 | **201 ACTIVE** |
| Student enrols in a course with no published version | 400 | **201 ACTIVE** |

## 5. Screenshots

In `docs/frontend/screenshots/`, desktop (1440 px) and mobile (390 px) for each, from synthetic seeded data:

`edu-web-015-{catalogue,filters,no-results,details,enrolled,unavailable}-{desktop,mobile}.png`

The catalogue and both detail views (desktop detail, mobile detail) and the mobile filtered list were looked at by eye; the rest were captured by the tests and not individually reviewed. In full-page desktop captures of long pages the sidebar stops at one screen height, which is how the existing fixed sidebar photographs.

The seeded suites for earlier sprints overwrite their own screenshots; those files were backed up first and restored.

## 6. How to repeat

The database seeding scripts are temporary files outside the repository, as in earlier sprints. `discovery-seeded.spec.ts` states the data it expects; set `E2E_DISCOVERY_IDS` and `E2E_PASSWORD`. Without them it is skipped.
