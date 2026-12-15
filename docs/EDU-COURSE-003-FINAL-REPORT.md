# EDU-COURSE-003 — Final report

Status: lifecycle verified on a real isolated PostgreSQL over real HTTP and in a real browser. Nine defects were found and fixed. Nothing committed, pushed, deployed or migrated; no schema change.

## Definition of done
| Item | Status |
|---|---|
| Isolated PostgreSQL established, 35 migrations applied | PASS |
| Tutor creates and submits a course via the real API (and UI) | PASS (after fixing D1–D3) |
| Data persists in PostgreSQL, survives app restart | PASS |
| Admin reviews, requests changes, approves, publishes | PASS (API); request-changes in browser NOT TESTED |
| Approval and publication are separate | PASS (after fixing D7, D8) |
| Published courses visible to eligible students | PASS |
| Unpublished (DRAFT, IN_REVIEW, rejected→DRAFT, APPROVED) inaccessible to students | PASS |
| ARCHIVED invisible to students | NOT TESTED |
| Tutor self-approval/publish and cross-tutor access blocked | PASS |
| Tutor sees changes-requested + feedback | PASS (API, new endpoint); UI NOT BUILT |
| Approval/publication audited | PASS |
| Required regression | PASS for API, type-checks, builds, Vitest, 44 related Playwright tests; full mocked Playwright suite NOT RUN |

## Commands
- DB: embedded PostgreSQL on 127.0.0.1:54329, migrations applied from `infra/database/migrations`.
- `npx jest src/modules/course-admin/tests/course-lifecycle.db.spec.ts --runInBand` → 25/25.
- `npx jest --runInBand` (fresh DB) → 98 suites, 469 tests.
- `npx playwright test e2e/course-lifecycle-real.spec.ts --workers=1` (E2E_REAL_API=1) → 5/5, in two invocations.

## Files
Modified: `services/api/src/modules/course-admin/{tutor-courses.service.ts,tutor-courses.controller.ts,course-admin.service.ts}`, `services/api/src/modules/learning-content/learning-content.service.ts`, `services/api/src/modules/course-admin/tests/{course-management.db.spec.ts,tutor-courses.spec.ts}`, `apps/web/src/components/admin-courses/editor.tsx`, `apps/web/src/components/tutor/course/builder.tsx`.
New: `services/api/src/modules/course-admin/tests/course-lifecycle.db.spec.ts`, `apps/web/e2e/course-lifecycle-real.spec.ts`, eight `docs/EDU-COURSE-003-*.md`, `docs/evidence/EDU-COURSE-003/`.
(Earlier uncommitted sprint files, e.g. EDU-ASSIGN-001/002, remain in the working tree untouched.)

## Remaining blockers / decisions
1. Admin can still publish a never-submitted DRAFT directly (by design for admin-created courses). Decide whether tutor-created courses must always go through review.
2. D7 reverses behaviour an earlier test relied on ("publish answers the review"). Confirm.
3. Outcomes are stored as a `CHAPTER` academic unit because the constraint forbids anything else; a schema change would be needed for a proper type (migration proposal not written).
4. No tutor UI for changes-requested feedback, editing or resubmitting; no browser test of the request-changes button.
5. Version-level publish of an approved first version does not set `courses.status`.
6. Full mocked Playwright suite not rerun (11 stale failures known from EDU-ASSIGN-002).
