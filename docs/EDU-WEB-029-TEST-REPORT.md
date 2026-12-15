# EDU-WEB-029 — Test Report

Status: **PASS WITH LIMITATIONS**

All database and browser tests ran against throwaway local PostgreSQL databases built from `infra/database/migrations`. The live database was not accessed and no live account was created.

## Results

| Check | Command (from the folder shown) | Result |
|---|---|---|
| API type check | `services/api`: `npx tsc --noEmit -p tsconfig.json` | Pass |
| API unit tests | `services/api`: `npx jest` | 71 suites, 225 tests passed |
| API database tests | `services/api`: `npx jest` on `*.db.spec.ts`, with a local `TEST_DATABASE_URL` | 12 suites, 85 tests passed |
| API build | `services/api`: `npm run build` | Pass |
| Web type check | `apps/web`: `npx tsc --noEmit` | Pass |
| Web unit and component tests | `apps/web`: `npx vitest run` | 26 files, 334 tests passed |
| Web production build | `apps/web`: `npm run build` | Pass |
| Browser tests, mocked API | `apps/web`: `npx playwright test`, non-seeded specs, 4 workers | 506 passed, 1 failed, 4 skipped (see below) |
| Browser tests, real API and database | `apps/web`: `npx playwright test`, one seeded suite per fresh database | 25 suites, 161 tests passed (see below) |

## New tests

**`services/api/.../learning-content/tests/course-discovery.db.spec.ts` (7).** Run before the fixes, 6 failed and 1 passed, which confirmed the audit findings. After the fixes all 7 pass.

1. A newly assigned course appears on the tutor's public record once the cache expires.
2. A visitor gets only public material on a preview lesson, and no internal fields.
3. The catalogue hides drafts and archived courses; filters and sorting work; invalid values are refused.
4. Published prerequisites are named, unpublished ones are not, and enrolment without them is refused.
5. Enrolment happens once, only into open courses; another student cannot read or cancel it.
6. An enrolled student gets no tutor-only or admin-only material; staff still see everything.
7. The public tutor profile carries no email or account ID, and disappears when unpublished.

**Web.** `tests/discovery.test.ts` (+3), `e2e/discovery.spec.ts` (+5, mocked API), `e2e/discovery-seeded.spec.ts` (+1, visitor journey against the real API).

## Security tests asked for in the brief (§12)

| # | Requirement | Covered by | Result |
|---|---|---|---|
| 1 | Public catalogue has no drafts | DB test 3 | Pass |
| 2 | No archived courses | DB test 3 | Pass |
| 3 | No enrolment into unpublished courses | DB test 5 | Pass |
| 4 | One student cannot access another's enrolment | DB test 5 | Pass |
| 5 | No duplicate enrolments | DB test 5 (409, one row) | Pass |
| 6 | IDs cannot bypass access | DB tests 3, 5 | Pass |
| 7 | Protected content before enrolment | DB test 2 | Pass |
| 8 | Tutor private information | DB test 7 | Pass, see limitation below |
| 9 | Admin operations protected | DB test 5 (student cannot publish) and existing admin suites | Pass |
| 10 | Payment restrictions | Not testable: no payment step exists | Not applicable |

## Failures seen during testing

| Failure | Cause | Outcome |
|---|---|---|
| Course page to tutor profile showed "This page couldn't load" | Real defect in new 029 code: two pages shared a query cache key with different data shapes. Found by the seeded test. | Fixed; the mocked test now covers that navigation |
| Seeded tutor filter returned 2 courses, not 1 | Wrong assertion: the seed also links that tutor to a second course | Assertion corrected |
| "mocked course pages fit 768px" timed out in the full run | `networkidle` timeout with 4 workers | Passed when run alone, at all 3 widths |
| `real-api` registration test: "Log out" not found after opening the account menu | Intermittent; the code under that test was not changed by 029. Cause not established. | Passed 7/7 on two consecutive reruns |

## Gaps and limitations

- The full mocked browser run was made before the cache-key fix. Only `discovery.spec.ts` was rerun after it (25 passed).
- Six seeded suites (enrolment, admin CMS, student, lesson player, tutor courses, dashboard) also ran before that fix, which changed only the new tutor profile component.
- One assertion in `tutor-schedule-seeded`, from EDU-WEB-025, is left out of runs because it fails on some weekdays.
- Seeded suites use the compiled API, so `services/api` must be built first.
- Nothing was tested against the live deployment for 029, because nothing from 029 is deployed.
- Screenshots of the catalogue, course page and mobile tutor profile were checked by eye. No automated accessibility audit was run.
- The public tutor profile still returns raw expertise and service records, which can include IDs of unpublished courses.
- `GET /resources/:id` still returns the storage key to users authorized for that resource.
