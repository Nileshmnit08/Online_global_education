# EDU-WEB-019 Implementation Report

**Status: PASS WITH LIMITATIONS.** Implemented and tested locally. Not committed, pushed, deployed or applied to any hosted database.

## Database

[`infra/database/migrations/0030_student_foreign_keys.sql`](../infra/database/migrations/0030_student_foreign_keys.sql) points the three `student_id` keys at `users(id)`. It runs in one transaction, can be run twice, changes no table, column or row, and aborts if any row holds a non-user ID. The full SQL, preflight and rollback are in that file.

## API (`services/api/src/modules/assessments`)

- `assessments.service.ts`: sanitised examination list with `attemptLimit`, `questionCount`, `maxNegativeMarks` and own `attempts`; answer release rule; attempt responses carry `answersReleased` and `answersReleaseAt`.
- `services/question-validation.service.ts`: reorders matching choices and ordering items.

**Response change:** `GET students/me/examinations` no longer returns `targets`, `examinationPolicy` or `createdBy`. The web app in this change set is updated to match. Any other consumer of that endpoint must be too.

## Web (`apps/web/src`)

| Screen | Change |
|---|---|
| Assignments | Total, pending, submitted, evaluated and overdue cards; description on each card; Under Review filter when applicable |
| Examinations list and details | In Progress, Completed, Results Available filters; attempts used; Resume and View result |
| Attempt | Progress bar; All / Unanswered / Marked question filter; mobile layout fix |
| Results | Attempt history; time taken; each answer; correct answers and explanations once released |
| Dashboard | "Assignments and assessments" card with counts, recent results and three shortcuts (`components/student/WorkSummary.tsx`) |

Lesson player and learning progress code were not edited.

## Tests added

- `services/api/src/database/student-foreign-keys.db.spec.ts`
- `services/api/src/modules/assessments/tests/student-exposure.spec.ts`
- `apps/web/tests/exam.test.ts` (extended)
- `apps/web/e2e/assessments-seeded.spec.ts` (new), and updates to `mocked`, `dashboard` and `exam-seeded` specs

Three existing expectations changed because the behaviour changed on purpose: the list no longer hides attempt-state filters, the results page lists attempts, and an open paper no longer shows which answers were right.

## Screenshots

Desktop and mobile pairs in [`docs/frontend/screenshots`](frontend/screenshots), all from a throwaway database, named `edu-web-019-*`: `dashboard`, `assignments`, `assignment-details`, `written-answer`, `submission-received`, `assessments`, `player`, `result-withheld`, `result-released`, `results`.

## Differences from the mockup

The mockup guided layout only; the existing design system was kept. Assignment details remain a page rather than a side panel, filters replace the Todo / Past Works tabs, "Marked" replaces "Bookmarked", and there is no drag-and-drop upload.

## To release (each needs your approval)

1. Run the preflight queries in the [audit report](EDU-WEB-019-AUDIT-REPORT.md) on the live database.
2. Apply 0030 by hand.
3. Commit and push. A push to `main` deploys both the web app and the API.

Steps 2 and 3 are independent: the security fixes do not need the migration.

## Known limitations

- **File upload does not work.** The submit screen already had a file control from earlier work; the API refuses to complete an upload because no storage exists. Written answers work.
- The live schema and data are unverified.
- Attempt history covers only examinations that still appear in the student's list.
- The examination list reads attempts once per examination. Fine at current volumes; worth batching if a student has many.
- An ordering question authored without an `items` list cannot be answered. This predates this work.
