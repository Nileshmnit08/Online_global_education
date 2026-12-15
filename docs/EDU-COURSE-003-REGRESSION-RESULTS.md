# EDU-COURSE-003 — Regression results

| Check | Command | Result |
|---|---|---|
| Full API Jest on a fresh throwaway DB (course-admin, learning-content, tutor courses, auth, authorization, assignments, parents, exams, …) | `npx jest --runInBand` in `services/api` with `TEST_DATABASE_URL` set | **PASS: 98 suites, 469 tests** |
| Course-admin + learning-content only | `npx jest src/modules/course-admin src/modules/learning-content --runInBand` | PASS: 13 suites, 80 tests |
| API type-check / production build | `npx tsc --noEmit`; `npm run build` | PASS / PASS |
| Web type-check | `npx tsc --noEmit` | PASS |
| Web Vitest | `npx vitest run` | PASS: 30 files, 391 tests (1 file, 2 tests skipped) |
| Web production build | `npm run build` | PASS |
| Playwright (mocked) on the built app: tutor course builder, admin CMS, tutor assignments, discovery | `npx playwright test e2e/tutor-course-builder.spec.ts e2e/admin-cms.spec.ts e2e/tutor-assignments.spec.ts e2e/discovery.spec.ts` | PASS: 44 |
| Playwright full mocked suite | — | **NOT RUN this sprint**. EDU-ASSIGN-002 recorded 11 stale failures in it (navigation-label, `lang`, removed copy) |
| `*-seeded` and `real-api` Playwright specs | — | NOT RUN (need seed scripts not in the repo) |

Existing tests changed because behaviour changed on purpose: `course-management.db.spec.ts` (approve before publish) and `tutor-courses.spec.ts` (mock versions now carry `status:'DRAFT'`).
Running the whole Jest suite twice on one database makes `seed-catalog.db.spec.ts` fail (it expects an unseeded database); the numbers above are from freshly built databases.
