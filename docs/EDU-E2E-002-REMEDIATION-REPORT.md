# EDU-E2E-002: academic operations defect remediation and full regression

Date: 2026-12-15. Scope: defects D1 to D11 from the EDU-E2E-001 audit (`docs/EDU-E2E-001-AUDIT-REPORT.md`).

Everything here was done locally. Nothing was committed, pushed or deployed. No production database, migration or configuration was touched. All database work used a throwaway local PostgreSQL with every repository migration applied, and no migration was added.

## 1. Summary

| Defect | Severity | Status |
|---|---|---|
| D1 Draft grade can never be released (500) | Critical | **FIXED** |
| D2 Exam marking guidance sent to students | Critical | **FIXED** |
| D3 Result released while the exam is in progress, or before marking | Critical | **FIXED** |
| D4 Tutor can assign work to any student | High | **FIXED** |
| D5 Tutor removed from a course keeps access | High | **FIXED** |
| D6 Withdrawn student can still submit; exam still listed | High | **FIXED** |
| D7 Parent analytics: wrong permission codes, fail-open | High | **FIXED** (API; no screen uses these endpoints yet) |
| D8 Submission rate ignores work never opened | Medium | **FIXED** |
| D9 Double click creates two resubmissions; two exam submits both succeed | Medium | **FIXED** |
| D10 Unsubmitted attempt can be returned for correction | Medium | **FIXED** |
| D11 Attachment upload fails with 500 | Medium | **PARTIALLY FIXED**: the 500 is fixed; real uploads are **BLOCKED** on a storage provider decision |

The evidence is one new real-database HTTP test, [academic-integrity.db.spec.ts](../services/api/src/modules/assignments/tests/academic-integrity.db.spec.ts). It reproduces every defect through the real API, guards, validation and PostgreSQL.

- **Before the fixes:** 13 of 13 tests failed, each for the reason the audit gave.
- **After the fixes:** 13 of 13 pass.

The full API suite (93 suites, 401 tests), the web unit tests, the web build and the mocked browser suite all pass. Section 13 gives the details.

## 2. Architecture findings

All eleven defects share one of four root causes.

1. **State changes were read-then-write without a guard.** Grades, attempts, submissions and results were read, checked in memory, then written. Two requests could both pass the check. Some writes had no check at all (D3, D9, D10).
   - **Fix:** every academic state change now uses one conditional update: "move from state A to state B only if the row is still in state A". The caller gets 409 Conflict if the row has moved on. This is the same compare-and-set pattern in each module: `transitionSubmission` for assignments, `transitionAttempt` for exams, and an update-or-create keyed on `evaluation_status = 'DRAFT'` for grades.
   - No schema change was needed. Unique constraints already in the database back these updates up: one evaluation per submission, and one attempt number per student per assignment or exam.
2. **Authorization looked at who created a record, not who holds the role now.** The tutor rule "created it, so may manage it" survived removal from the course (D5).
   - **Fix:** the tutor must currently be assigned to the course, checked on every request.
   - Students and parents follow the same rule. Current enrolment (D6) and currently granted permission (D7) are now checked on each request.
3. **Data for students was filtered with a denylist.** Exam question data was sent with a fixed list of answer fields removed, so any other field leaked (D2).
   - **Fix:** the server now sends only the fields a student needs to answer.
4. **Analytics were computed from the records that happened to exist.** The submission rate counted only work the student had opened (D8). It is now computed from the assignments actually set for the student.

## 3. Defect detail

Each entry gives the original root cause (with code and database evidence), the reproduction, the fix, the security impact and the regression tests. Test names refer to `academic-integrity.db.spec.ts` unless stated.

### D1: a saved draft grade can never be released

- **Root cause.**
  - The database allows one evaluation per submission: `assignment_evaluations.submission_id` is UNIQUE (migration 0001), although the Prisma schema does not declare it.
  - `createEvaluation` always inserted a new row, so releasing after a draft hit the unique constraint.
  - That error (Prisma P2002) is not mapped by the global exception filter, so the API returned 500.
  - Re-evaluating an already released grade returned 400 rather than a conflict.
- **Reproduction.** Save a grade with `publish:false`, then release it. Before the fix: 500. Re-evaluating a released grade: 400.
- **Fix.**
  - In [assignments.repository.ts](../services/api/src/modules/assignments/assignments.repository.ts), `saveEvaluation` first updates the existing row while it is still `DRAFT`. If there is none it creates one. If another request created one first, it returns null.
  - In [assignments.service.ts](../services/api/src/modules/assignments/assignments.service.ts), `evaluateSubmission`:
    - refuses a grade that is already released (409);
    - refuses work that has not been handed in (400);
    - turns a lost race into 409;
    - on release, moves the submission to EVALUATED through `transitionSubmission`.
  - The audit log entry now records the previous draft marks and status beside the new ones.
- **Security impact.**
  - *Before:* drafts blocked grading for good. Tutors were told never to save drafts.
  - *After:* there is one evaluation per submission, drafts can be released, and a released grade cannot be overwritten through this endpoint. Every change is audited with its previous value.
- **Tests:** `D1 grades › releases a grade that was first saved as a draft, keeping one evaluation per submission`, and `D1 grades › refuses to change a released grade through evaluate`. Both pass. The first checks:
  - the student sees exactly one evaluation (80) with `privateNotes` null;
  - the database holds one row;
  - the audit actions are `CREATE_ASSIGNMENT, PUBLISH_ASSIGNMENT, SAVE_DRAFT_EVALUATION ×2, PUBLISH_EVALUATION`.

### D2: exam marking guidance reaches students

- **Root cause.** `stripAnswerKeysForStudent` in [question-validation.service.ts](../services/api/src/modules/assessments/services/question-validation.service.ts) removed a fixed list of key names and passed everything else through. `sampleAnswer`, `keywords`, `modelAnswer`, hints and notes all reached students.
- **Reproduction.** Five question types, each carrying a marker string (SECRET-HINT, SECRET-SAMPLE, SECRET-MODEL, SECRET-NOTE), then start the exam as a student. Before the fix, the payload contained `"hint":"SECRET-HINT"`, `sampleAnswer`, `keywords`, `modelAnswer` and `notes`.
- **Fix.** The function is now an allowlist:
  - matching questions get `leftItems` and `rightItems` (right column shuffled);
  - ordering questions get `items` (shuffled);
  - every other type gets `{}`.

  These are the only fields the student exam screen reads (`apps/web/src/lib/exam.ts`, `itemsOf` and `isSupported`).
- **Security impact.**
  - *Before:* model answers and marking keywords could be read in the browser during the exam.
  - *After:* nothing beyond what is needed to answer is sent before answers are released. Fields added to questions later are withheld by default.
- **Test:** `D2 examination papers › sends students only the question fields they need before answers are released`. Passes. It checks:
  - no marker strings, `correctOption` or `correctOrder` appear;
  - the answerable fields are still present;
  - the short-answer `questionData` is `{}`.

### D3: a result can be released while the exam is in progress, or before marking

- **Root cause.** In [assessments.service.ts](../services/api/src/modules/assessments/assessments.service.ts):
  - `publishAttemptResult` had no state check;
  - `evaluateAttemptManually` always set the result to EVALUATED, even when written answers were still unmarked.
- **Reproduction.** Before the fix:
  - releasing an attempt in progress returned 201, recorded 0 and FAIL, and locked the student out;
  - after a partial marking the result was already released.
- **Fix.**
  - **Release** first claims the attempt with one conditional update. The attempt must be handed in (SUBMITTED or AUTO_SUBMITTED) and fully marked (EVALUATED); it then becomes PUBLISHED. Otherwise the request gets 409 with a specific message: still sitting, mark every written answer first, or already released.
    - Marks are read after the claim, so the result row uses the final marks.
    - If writing the result fails, the attempt goes back to EVALUATED and can be released again.
  - **Manual marking:**
    - opens only on a handed-in attempt whose result is not yet released (409 otherwise);
    - holds the result at PENDING while marks are written;
    - sets EVALUATED only when every question carries an automatic or manual mark;
    - now writes an `EVALUATE_ATTEMPT` audit entry with the previous and new marks.
- **Security impact.**
  - *Before:* a tutor could, by API, fail a student mid-exam or release a partial score.
  - *After:* a result is released once, only for a handed-in and fully marked attempt.
- **Tests:** `D3 and D9 examination results › does not release the result of an attempt that is still in progress`, and `… › releases a result only after every written answer is marked`. Both pass. They check:
  - publishing an attempt in progress gives 409, creates no result row, and the student can still answer;
  - after hand-in the result is PENDING and publishing gives 409;
  - after partial marking it is still PENDING and publishing gives 409;
  - after full marking it is EVALUATED (6 marks); publishing returns 6/8 = 75%, the student sees 6, and marking afterwards gives 409.

### D4: a tutor can assign work to any student

- **Root cause.** `createAssignment` stored targets as supplied by the browser, with no check that they belonged to the course.
- **Reproduction.** A tutor targeted a student enrolled only on another course, and an enrolment target for another course. Before the fix: 201.
- **Fix.** `assertTargetsInCourse`. Each target must belong to the assignment's course:
  - a student target must be currently enrolled on it;
  - a course-enrolment target must be this course;
  - a group target must be a group of this course;
  - a class target is accepted only from an admin.

  Admins are held to the same rule. Work set for someone who is not on the course could never be done (see D6).
- **Security impact.**
  - *Before:* a tutor could push content and deadlines to any student on the platform.
  - *After:* targets are limited to the course's own students and groups, checked on the server.
- **Test:** `D4 and D5 tutor scope › refuses assignment targets outside the course`. Passes: 403, 403, then 201 for an enrolled student.

### D5: a tutor removed from a course keeps access

- **Root cause.** `assertCanManageAssignment` let the creator through (`createdBy === actor.userId`) whether or not they were still assigned to the course. `listTutorAssignments` listed by creator.
- **Reproduction.** Delete the tutor's course assignment (`tutor_subject_expertise`). Before the fix, listing submissions still returned 200.
- **Fix.**
  - The creator shortcut is removed; only an admin, or a tutor currently assigned to the course, passes.
  - The tutor's assignment list keeps only courses they are still assigned to.
- **Security impact.**
  - *Before:* a removed tutor kept access to student work for good.
  - *After:* removal takes effect on the next request.
- **Test:** `D4 and D5 tutor scope › ends access to assignments when the tutor is removed from the course`. Passes: 403, and the assignment is gone from the list. The assignment is restored afterwards.

### D6: a withdrawn student can still submit, and still sees the exam

- **Root cause.** Student checks on assignments and exams looked only at targeting, never at current enrolment. The Prisma exam list included student-targeted exams of courses the student had left.
- **Reproduction.** The student cancels their enrolment. Before the fix, submitting an existing draft returned 201 and the exam was still listed.
- **Fix.**
  - **Assignments.** `assertStudentTargeted` also requires current enrolment on the assignment's course. Reading stays allowed when the student has already handed work in, so their history remains visible.
    - Starting, saving a draft and submitting all apply this check.
    - The student's assignment list applies the same rule, in both the Prisma and in-memory repositories.
  - **Exams.**
    - Starting requires current enrolment.
    - The instructions page stays readable only for an exam already handed in.
    - The exam list leaves out exams of courses the student has left, unless the student has handed in an attempt.
  - "History" means work actually handed in (`submittedAt` set). An abandoned draft does not keep a withdrawn student's access.
- **Security impact.**
  - *Before:* a withdrawn student kept working on course material.
  - *After:* access ends with the enrolment, and handed-in work stays visible.
- **Test:** `D6 withdrawn students › stops a withdrawn student starting or handing in work for the course`. Passes. Submitting the draft, starting the assignment and starting the exam all return 403, and neither item is listed.

### D7: parent analytics use the wrong permission codes and fail open

- **Root cause.** `isParentAuthorizedForStudent` in [learning-delivery.repository.ts](../services/api/src/modules/learning-delivery/learning-delivery.repository.ts) had two faults:
  - it returned **true** when a relationship had no permission rows at all;
  - otherwise it looked for `VIEW_LEARNING_PROGRESS`, `VIEW_ACADEMIC_PROGRESS` and `learning_progress.view`, codes the platform never grants. The real codes include `VIEW_PROGRESS`, `VIEW_RESULTS` and `VIEW_ASSIGNMENTS`.
- **Reproduction.** A relationship with no permission rows. Before the fix, the parent overview returned 200.
- **Fix.**
  - A new repository method, `getParentGrantedPermissions`, returns the codes currently GRANTED on an active link. `isParentAuthorizedForStudent` now requires `VIEW_PROGRESS` and fails closed.
  - The analytics parent endpoints check `VIEW_PROGRESS`. They show:
    - exam figures only with `VIEW_RESULTS`;
    - assignment figures only with `VIEW_ASSIGNMENTS`;
    - the overall score and subject averages only with both.

    A `withheld` list names the hidden figures, so a parent screen can show "not shared" rather than "no data".
  - **Why the marks are hidden:** fixing the codes alone would have exposed marks. Every verified parent receives `VIEW_PROGRESS` by default, and marks belong to `VIEW_RESULTS` and `VIEW_ASSIGNMENTS`, which the student grants separately.
- **Security impact.**
  - *Before:* a relationship with no permission records saw all analytics. Properly permitted parents saw nothing.
  - *After:*
    - a missing permission means no access;
    - revocation takes effect on the next request;
    - marks follow the student's sharing choices.
- **Tests:**
  - `D7 parent analytics › refuses a relationship with no permission records` passes. It returns 403, then 200 with all three mark figures null under `VIEW_PROGRESS`, then an exam average of 75 with `VIEW_RESULTS`, then 403 after revocation.
  - Unit test `learning-analytics.service.spec.ts › shows a parent marks only for what the student shared, and nothing without progress sharing` passes. It covers:
    - assignments shared but results not;
    - everything shared;
    - results without progress;
    - nothing shared.
- **Frontend.** No current screen calls `/analytics/parents/...`. The parent portal uses the parents module, which already enforced these permissions. `StudentAnalyticsDashboard` in public-web is not mounted anywhere.

### D8: the submission rate ignores work never opened

- **Root cause.** `getStudentSourceData` in [learning-analytics.repository.ts](../services/api/src/modules/learning-analytics/learning-analytics.repository.ts) built the assignment list from submission rows only:
  - an assignment never opened had no row, so it was never counted;
  - each resubmission counted as a separate assignment.
- **Reproduction.** A new learner hands in one assignment and never opens one that is past due. Before the fix: 100%.
- **Fix.**
  - There is now one entry per assignment. Published assignments set for the student on their courses are merged with the student's submissions, using the same targeting rules as the student's own list.
  - An assignment counts once it is handed in or past its due date. Open work not yet due is not counted against the student. Cancelled work stays excluded, as before.
  - The tutor-facing explanation in [detail.tsx](../apps/web/src/components/tutor/students/detail.tsx) is updated to match.
- **Security impact.** None. This is an accuracy fix. Every figure still comes from persisted records; nothing defaults to zero.
- **Test:** `D8 submission rate › counts assignments that are due but were never opened`. Passes: one handed in, one past due and unopened, one open and unopened gives 50. The existing unit expectation of 50% with cancelled work excluded still holds.

### D9: duplicate resubmissions and duplicate exam submits

- **Root cause.**
  - `resubmitSubmission` did not check that it was acting on the latest attempt. It computed the next attempt number from a stale read, so two requests could both create an attempt, or the second got a P2002 error and a 500.
  - Exam `finalizeSubmission` graded and wrote without first claiming the attempt.
- **Reproduction.** Before the fix, two simultaneous resubmits both returned 201, and two simultaneous exam submits both returned 201.
- **Fix.**
  - **Resubmission:**
    - must act on the latest attempt, and that attempt must have been handed in (409 otherwise);
    - the new attempt number is the latest plus one;
    - a unique-constraint race now returns 409 instead of 500.
  - **Submitting** an assignment draft claims IN_PROGRESS to SUBMITTED with one conditional update.
  - **Exam hand-in** claims IN_PROGRESS to SUBMITTED or AUTO_SUBMITTED before grading, and grades the answers as stored at that moment.
    - A second submit gets 409.
    - The deadline sweep in "read attempt" shows the attempt as it now stands.
- **Security impact.**
  - *Before:* attempts could be used up by a double click, and duplicate grading or audit entries were possible.
  - *After:* exactly one transition per action.
- **Tests:**
  - `D9 and D10 submission state › creates one resubmission for a double click` passes: [201, 409], and the attempt count is 2.
  - The exam double submit is inside the D3 tests: [201, 409].

### D10: an unsubmitted attempt can be returned for correction

- **Root cause.** `returnSubmissionForRevision` had no status check.
- **Reproduction.** Returning a draft. Before the fix: 201.
- **Fix.**
  - The submission is first claimed from a handed-in state (submitted, late, resubmitted, under review or evaluated) to RETURNED_FOR_REVISION. Otherwise the request gets 409 "Only work that has been handed in can be returned, and only once".
  - The revision request is created only after a successful claim.
- **Security impact.**
  - *Before:* a draft could be put into a revision state it was never in.
  - *After:* a return is valid and happens once.
- **Test:** `D9 and D10 submission state › returns only submitted work, and only once`. Passes:
  - returning a draft gives 409;
  - after submit, a double return gives [201, 409];
  - exactly one revision request exists.

### D11: attachment upload fails with 500

- **Root cause.**
  - `initiateAssignmentUpload` wrote `status: 'ACTIVE'`. The database check on `learning_resources.status` (migration 0024; column renamed in 0029) allows only DRAFT, READY and ARCHIVED, so the insert failed with 500.
  - Separately, nothing confirms that a file arrived, because there is no storage provider. A file that never arrived could still be attached.
- **Reproduction.** Before the fix, initiating an upload returned 500.
- **Fix.**
  - Initiation writes `DRAFT`.
  - Attaching requires the resource's `scanStatus` to be `CLEAN`, which only storage can set. Otherwise the request gets 400: the file "has not finished uploading and cannot be attached yet".
  - Confirmation still returns 409 because there is no storage.
- **Security impact.**
  - *Before:* the upload crashed, and an unconfirmed file reference could be handed in.
  - *After:* the upload request is recorded and nothing unconfirmed can be attached.
- **Test:** `D11 attachments › records an upload request instead of failing, and refuses to attach a file that never arrived`. Passes: 201, 409, then 400. A new unit test, `file-security.spec.ts › refuses a file whose upload storage has not confirmed, writing nothing`, also passes.
- **Status.** **PARTIALLY FIXED.** Real file hand-in is **BLOCKED**: it needs an approved storage provider, bucket and scanning, which are outside this sprint's authority.

## 4. Defect remediation matrix

| | Root cause class | Layer fixed | Schema change | Before | After | Test |
|---|---|---|---|---|---|---|
| D1 | Unguarded write, always insert | Repository and service | None (uses existing UNIQUE) | 500, then 400 | 201, then 409 | D1 ×2 |
| D2 | Denylist | Service | None | Secrets in payload | Allowlist | D2 |
| D3 | No state machine | Service, repository | None | 201, released mid-exam | 409 until marked | D3 ×2 |
| D4 | Trusted browser targets | Service | None | 201 | 403 | D4 |
| D5 | Creator shortcut | Service | None | 200 | 403 | D5 |
| D6 | No enrolment check | Service, repositories | None | 201, listed | 403, not listed | D6 |
| D7 | Fail-open, wrong codes | Repository, service | None | 200 with no permissions | 403; marks need their permission | D7, unit |
| D8 | Rate from submissions only | Repository | None | 100% | 50% | D8 |
| D9 | Stale read, no claim | Service, repositories | None | [201, 201] | [201, 409] | D9, D3 |
| D10 | No status check | Service | None | 201 | 409 | D10 |
| D11 | Invalid status; unconfirmed attach | Service | None | 500 | 201, 409, 400 | D11, unit |

## 5. Database and migration impact

- **No migration was added or changed, and none needs to be applied to production for these fixes.**
- The fixes rely on constraints that already exist in production:
  - `assignment_evaluations.submission_id` UNIQUE;
  - `assignment_submissions (assignment_id, student_id, attempt_number)` UNIQUE;
  - `examination_attempts (examination_id, student_id, attempt_number)` UNIQUE;
  - the `learning_resources.status` check.
- Conditional updates (`updateMany … where state in (…)`) are single SQL statements. They need no transactions or locks.
- **Schema drift, documented and not changed:**
  - the Prisma schema does not declare `submission_id` as `@unique`;
  - the Prisma default for `learning_resources.status` is `'ACTIVE'`, which the database rejects.

  Both should be aligned in a later approved change.

## 6. API changes

All of these are behaviour changes. No routes, request shapes or response shapes were removed.

**New 409 Conflict responses:**
- releasing or re-marking a released grade, or a lost evaluation race;
- returning work that was not handed in, or returning it twice;
- a second submit;
- a stale resubmit;
- exam submit, mark or publish in the wrong state.

**New 403 Forbidden responses:**
- assignment targets outside the course;
- a tutor no longer assigned to the course;
- a withdrawn student working on assignments or starting exams;
- parent analytics without `VIEW_PROGRESS`.

**New 400 Bad Request:** attaching a file that storage has not confirmed.

**Response changes:**
- Parent analytics overview and subjects responses gain `withheld: string[]`.
- In the parent progress response, `assignments` or `examinations` are `null` when the matching permission is not granted.
- Student exam question data before release contains only `leftItems`, `rightItems` or `items`.

**Audit:**
- grade evaluations record their previous values;
- a new `EVALUATE_ATTEMPT` exam audit action is added.

## 7. Frontend changes

- **Tutor grading form.** In [form.tsx](../apps/web/src/components/tutor/evaluation/form.tsx), the note no longer says drafts "block the evaluation permanently". It now reads: "Saving a draft is not offered on this screen. Publishing is final". No draft feature was added.
  - The form already shows API errors in an alert, so the new 409 messages appear in its existing error state.
- **Tutor student detail.** The submission-rate explanation in [detail.tsx](../apps/web/src/components/tutor/students/detail.tsx) now describes the corrected calculation.
- **Screens checked against the new behaviour:**
  - The assignment grading form and the revision form have one-shot guards and show server errors. The revision form already refused evaluated or unsubmitted work on the client; the server is now the authority.
  - The student exam screen reads only the allowlisted fields.
- **What has no screen.** There is no tutor screen for marking or releasing exam results, so D3 applies at the API only. No parent screen uses the analytics endpoints (D7).

## 8. Security findings

All of D1 to D7 and D9 to D11 had an authorization or integrity dimension; each is closed as described above. Remaining findings:

1. **Separate finding, not fixed (out of scope).** `learning-content` `completeResourceUpload` still accepts a `scanStatus` from the browser. That is the general content upload, not assignment upload. It should get the same treatment as assignment uploads.
2. **Residual race, documented.** An exam answer saved at the same moment as the hand-in can be stored after the attempt was graded. It is not counted, and the stored grading is consistent with the attempt's hand-in time. Fixing it fully needs the answer save to check the attempt state inside one statement.
3. **Residual non-atomic pairs, documented.** Two pairs of writes are not in one transaction:
   - releasing an assignment grade and moving the submission to EVALUATED;
   - claiming an exam release and writing its result row.

   Each pair is ordered so that a failure leaves a state that can be retried, and the exam release rolls its claim back. Wrapping each pair in a database transaction would remove the window.
4. **Admin targeting.** Admins can no longer set assignments for students outside the course. That work could never be done anyway (see D6).

## 9. Existing tests changed, and why

No test was deleted or skipped, and no assertion was loosened. Three fixtures relied on the defects and now model valid data:

- [assignments.service.spec.ts](../services/api/src/modules/assignments/tests/assignments.service.spec.ts): the student and the non-target student are enrolled on the course, and the group belongs to the course. Previously work was set for a student on no course (D4 and D6). The non-target student is now enrolled, so the test proves that targeting, not enrolment, keeps them out.
- [file-security.spec.ts](../services/api/src/modules/assignments/tests/file-security.spec.ts): attached files are storage-confirmed (`CLEAN`), and the browser-confirmation test still uses an unconfirmed upload. Added one test: an unconfirmed file is refused and nothing is written.
- [assignments.integration.spec.ts](../services/api/src/modules/assignments/tests/assignments.integration.spec.ts): attaching the unconfirmed photo now expects **400**, not 201. The flow continues with the written answer. This test is stricter than before.
- [parent-assignments.db.spec.ts](../services/api/src/modules/parents/tests/parent-assignments.db.spec.ts): Ben and the stranger were given work on a course they were not enrolled on. They are now enrolled on a second course, and that work is set there.
  - The course filter count moves from 8 to 7.
  - A new assertion shows the second course filter returns only Ben's work.
- [exam-seeded.spec.ts](../apps/web/e2e/exam-seeded.spec.ts): student B's exam list no longer expects an exam of a course she is not enrolled on (section 12).
- [in-memory-learning-delivery.repository.ts](../services/api/src/modules/learning-delivery/tests/in-memory-learning-delivery.repository.ts): `seedParentAuthorization` takes the permissions granted. The default is the three academic ones, which matches what the existing tests modelled.

## 10. Focused test results

| Run | Result |
|---|---|
| `academic-integrity.db.spec.ts` before the fixes | **13 failed / 13** (log: `e2e002-before.log` in the session scratch folder) |
| `academic-integrity.db.spec.ts` after the fixes | **13 passed / 13** |
| Unit and integration specs for assignments, assessments, analytics, delivery and parents | 16 suites, 53 passed; 3 database suites skipped without a database |
| `parent-assignments.db.spec.ts` | 10 / 10 passed |

## 11. Full regression results

| Check | Result |
|---|---|
| API `tsc --noEmit` | Clean |
| API `npm run build` | Succeeds |
| API full jest with real database (fresh throwaway PostgreSQL, all migrations) | **93 / 93 suites, 401 / 401 tests passed** |
| Web `tsc --noEmit` | Clean |
| Web vitest | 28 files passed (1 skipped); 345 passed, 2 skipped |
| Web `npm run build` | Succeeds |
| Mocked Playwright (msedge, 2 workers) | **537 passed, 0 failed**; 179 skipped (seeded suites, which need their own environment) |
| Seeded Playwright suites against a real API and database | See section 12 |

**Note on the full-suite runs.** A second full run on the *same* test database failed one test, `seed-catalog.db.spec.ts`. That spec creates the catalogue and does not remove it, so it needs a fresh database; my changes do not touch it. On a fresh database everything passes, as the table shows.

## 12. Seeded browser suites

These suites run against the compiled API on a fresh throwaway database for each suite. They are the ones that touch assignments, exams, grading, analytics and parents.

| Suite | First run | Final run |
|---|---|---|
| exam-seeded | 1 failed, 3 did not run | **4 passed** |
| assessments-seeded | 1 failed, 3 did not run | **4 passed** |
| tutor-evaluation-seeded | 1 failed, 6 did not run | **9 passed** |
| tutor-students-seeded | 7 passed | 7 passed |
| analytics-seeded | 2 passed | 2 passed |
| parent-assignments-seeded | 6 passed | 6 passed |
| student-seeded | 7 passed | 7 passed |
| dashboard-seeded | 4 passed | 4 passed |
| real-api | 7 passed | 7 passed |
| tutor-reviews-seeded | | 7 passed |
| admin-oversight-seeded | | 7 passed |
| communications-seeded | | 9 passed |

All three first-run failures came from seed data that depended on the defects. None was a regression.

- **Exam seed.** Student B was given an Algebra exam and started it, but B is not enrolled on Algebra (D6). The seed stopped there, and assessments-seeded depends on its output.
  - *Fix:* B's exam is now on B's own course.
- **Grading seed.** Tutor 2 created "Cells report" on Biology but was never assigned to Biology. Only the creator shortcut (D5) kept it visible.
  - *Fix:* the seed now assigns tutor 2 to Biology.
- **`exam-seeded.spec.ts` assertion.** Student B's exam list expected "Mid-term mathematics". That exam was aimed at B directly in the database, on a course B is not enrolled on.
  - *Change:* the assertion now expects B's two own exams only, with a comment naming D6. It now checks that an exam of a course B is not on does not appear, so the test is stricter than before.

The seeds are local test scripts outside the repository. Their originals are kept beside them as `*.pre-e2e002`.

Not re-run in this sprint, because nothing they cover was changed: tutor-account, tutor, account, certificates, tutor-workspace, tutor-services, parent-classes, classes, admin-accounts, discovery, tutor-courses, tutor-schedule, admin-cms, enrolment and lesson-player.

## 13. Outstanding blockers

1. **File storage (D11).** Real attachments need an approved storage provider, bucket, signed upload and virus scanning. Until then students can hand in written answers only, and the screen says why.
2. **No exam marking screen for tutors.** Written exam answers can be marked and released only through the API. Note that an unanswered written question must be explicitly given a mark, even 0, before the result can be released.
3. **Schema alignment.** The Prisma schema should be brought in line with the database (section 5). This needs an approved change.

## 14. Recommended next sprint

1. **Tutor exam marking and release screen.** List handed-in attempts and mark each written answer, including unanswered ones. Then release, with the new 409 states shown as guidance.
2. **Draft grades in the tutor form.** This is now supported by the API and would let tutors save and come back.
3. **Atomic pairs.** Wrap the two write pairs in section 8, item 3 in transactions. Make the exam answer save conditional on the attempt still being in progress.
4. **Content upload.** Apply the D11 rule (no browser-supplied scan status) to the general content upload.
5. **Parent analytics screen.** Use the parent analytics endpoints, showing `withheld` figures as "not shared by your child".
6. **Storage decision.** Choose a storage provider for attachments (paid service, needs approval).
