# EDU-WEB-010: Tutor Assignment Review, Evaluation & Student Feedback

**Status: NOT COMPLETE.** Tutors can see their assignments and the queue of submissions waiting for evaluation. They can read a submission, open its files, give marks and feedback, publish the evaluation, request a revision and browse their evaluation history. All of that works against the real API on a throwaway database. Some required parts are blocked or unsafe because of backend defects that I confirmed and did not work around: draft evaluations cannot be saved, there is no eligibility check on revision requests, any signed-in user can fetch another student's file, and no real file storage exists. Nothing was committed. No migration, `prisma db push` or reset was run. No live Supabase data was touched; all browser runs used a throwaway embedded PostgreSQL.

## 1. Prerequisites checked

EDU-WEB-008 (tutor portal) and EDU-WEB-009 (course management) are built, and both are themselves NOT COMPLETE. The assignment module (`services/api/src/modules/assignments`) has real tutor routes, an evaluation table, a revision table and student-side release rules. I read the controller, DTOs, service, repository and Prisma models, then probed the live API on the throwaway database (`eval-probe1.txt`).

## 2. What was built

| Route | Content |
|---|---|
| `/tutor/assignments` | `TutorEvaluationDashboard`: Pending evaluations, Evaluated submissions and Revision requested cards. Assignment list with course, submissions handed in, pending count, due date and status. Filters: All, Pending review, In progress, Evaluated, Revision requested, plus title search. The earlier assignment tools stay below it, unchanged |
| `/tutor/assignments/pending` | `PendingAssignmentList`: every submission awaiting evaluation, oldest first, with search and a Review button |
| `/tutor/assignments/[assignmentId]` | The assignment's settings and every attempt students made, with state and published marks |
| `/tutor/submissions/[submissionId]` | `SubmissionReview` and `StudentSubmissionDetails`: student, course, assignment, submission date, attempt "n of max", late flag, written answer, comment, files (`DocumentPreview`), all attempts by the student, and the evaluation and revision history |
| `/tutor/submissions/[submissionId]/evaluate` | `EvaluationForm`: `MarksInput`, `TutorFeedbackEditor`, `EvaluationConfirmation`, and a second tab `RevisionRequestForm` |
| `/tutor/evaluations` | `EvaluationHistory`: search, course, status and date filters |
| `/tutor/evaluations/[evaluationId]` | One evaluation in full |

Behaviour that follows the backend:

- **Marks:** must be a number from 0 to the assignment's maximum, with up to two decimals. Negative, above-maximum, text and exponent values are refused on the page before anything is sent. The server refuses them as well. The maximum comes from the assignment record.
- **Publishing:** the form always sends `publish: true` explicitly, because the API publishes by default. A confirmation dialog shows the marks, percentage and feedback and says the student will see them straight away and that they cannot be changed. Success appears only after the API answers. A refusal or service failure is shown in the dialog and the typed work is kept. A double click sends one request.
- **Revision:** instructions are required (up to 4000 characters), confirmed, and sent. The student's earlier attempt stays on record. Revision is offered only where the assignment allows resubmission and the student still has attempts, and not when one is already open.
- **Original submissions are never changed.** The pages only read them. Written answers are shown as plain text, never as markup (tested).
- **Files:** a short-lived link is requested from the API only when the tutor presses Open or Download. It is handed straight to the browser and never put on the page (tested: the page source contains neither the host nor the signature). PDF and JPG/PNG open in a new tab. Word and PowerPoint are download-only, with a message, because no preview service exists. Other types say they cannot be previewed. A file still being scanned, missing or forbidden says why.
- **History:** lists only evaluations written by the signed-in tutor. Another evaluator's evaluation on the same assignment, and an evaluation id belonging to someone else, show as unavailable.
- **Deep links:** a submission page works with or without `?assignmentId=`; without it, the submission is found among the tutor's own assignments.

## 3. API mapping

Envelope `{data, meta, error}` under `/api/v1`. All routes need a bearer token. The roles for tutor routes are TUTOR, TEACHER, ACADEMIC_MANAGER, PLATFORM_ADMIN, SUPER_ADMIN and INSTITUTION_ADMIN. For one assignment, the service allows its creator, an administrator, or a tutor "assigned to the course" (see G1).

| Feature | Route | Request | Response | Validation and errors (observed) |
|---|---|---|---|---|
| Assigned assignments | GET `/assignments?courseId=` | – | `Assignment[]` (id, courseId, title, status, dueAt, maximumMarks, allowResubmission, maximumAttempts, instructions…) | Tutors get only assignments they created. 403 for students |
| Assignment details | GET `/assignments/:id` | – | assignment, targets, resources | 403 if not allowed to manage it, 404 if missing |
| Submissions (pending, evaluated, attempts) | GET `/assignments/:id/submissions` | – | `Submission[]` with `files`, `evaluations` (including drafts and private notes), `revisionRequests` | 403 for other tutors. No student name or photo |
| Submission details | GET `/assignments/:id/submissions/:sid` | – | one submission | 404 if the id does not belong to the assignment |
| Attachment access | GET `/resources/:rid` | – | metadata plus `signedDownload.downloadUrl` (5-minute link) when scan is CLEAN | 403 `scanStatus: PENDING`, 404. **No relationship check, see E3** |
| Save and publish evaluation | POST `/assignments/submissions/:sid/evaluate` | `{marksObtained ≥ 0, feedback ≤ 4000, privateNotes ≤ 4000, publish (default true)}` | the evaluation | 400 negative, non-numeric, missing, text too long, above maximum, or status not SUBMITTED / LATE_SUBMITTED / RESUBMITTED / UNDER_REVIEW. 403 other tutor. **Draft cannot be completed, see E1** |
| Request revision | POST `/assignments/submissions/:sid/return` | `{revisionInstructions ≤ 4000}` | `{submission, revision}` | 400 empty. 403 other tutor. **No eligibility checks, see E2** |
| Evaluation history | none | – | – | Built from the `evaluations` of each submission (E8) |
| Student result release | GET `/assignments/submissions/:sid/status` | – | submission with only PUBLISHED evaluations, `privateNotes` set to null | Verified |

## 4. Missing or broken backend functionality

| # | Finding (confirmed on the throwaway database) | Effect | Smallest safe fix |
|---|---|---|---|
| **E1** | **A saved draft evaluation can never be completed.** The database has `UNIQUE (submission_id)` on `assignment_evaluations` (index `assignment_evaluations_submission_id_key`); the Prisma model does not declare it. Saving a draft returned 201, then a second draft and a publish on the same submission both returned 500. No endpoint edits or publishes a draft | "Save draft" would permanently block the evaluation, so the page does not offer it. A submission that already has a draft is shown as "cannot be evaluated here" | Add update/publish for an existing evaluation; return 409 instead of 500; declare the unique index in Prisma |
| **E2** | **Revision requests are not checked.** `return` accepted an already published (EVALUATED) submission and an IN_PROGRESS draft. It changed the status to RETURNED_FOR_REVISION while the student could still see a published mark. It checks neither `allowResubmission` nor the attempt limit. No deadline field exists | The page guards it (only waiting attempts, resubmission allowed, attempts left, none already open), but the server must enforce it | Validate state, setting and limit in `returnSubmissionForRevision` |
| **E3** | **Any signed-in user can fetch a student's submission file.** `GET /resources/:id` has no role or relationship check beyond access level; an unrelated tutor and an unrelated student both got 200 and a signed link for another student's CLEAN file | Protection rests only on resource ids being unguessable | Authorise by the submission's student and the assignment's managers |
| **E4** | **There is no real file storage.** Signed links point to the placeholder host `storage.private.edu-platform.internal`. Student upload (`/assignment-uploads/initiate`) returns 500 (the same defect as EDU-WEB-009 B1). So students cannot attach files, and a stored file cannot be downloaded. The upload completion lets the uploader set the scan result | The attachment UI is built and tested up to handing over the link, but no real file was opened. File fixtures were inserted directly into the throwaway database | Connect a private bucket (needs your approval) and fix the B1 insert |
| E5 | No student names or photos for tutors | Student shown as "Student 514eefc8" plus the full identifier | Add to the tutor submission payload |
| E6 | No evaluation deadline or revision deadline | "Overdue evaluations" card and revision deadline are omitted, with a note | Product decision |
| E7 | Feedback is one text field (≤ 4000). No strengths / improvements / per-question model | A button inserts "Strengths / Areas to improve / Suggested next steps" headings into the text | Product decision |
| E8 | No tutor-wide pending list, assignment list for colleagues, or evaluation history endpoint | The page makes one request per assignment (first 30) and says so | Add endpoints |
| E9 | Grading authority rests on the self-declared tutor-to-course link (EDU-WEB-009 G1). From the code (not re-probed here): a tutor who declares expertise in a course can open and evaluate that course's assignments | Needs the approved assignment fix from the backend sprint | Admin-approved assignment |
| E10 | Attempt limit counts an in-progress attempt, so the same rule is used for revision eligibility | A student with a draft second attempt of two cannot be sent another revision | None needed |

## 5. Security test results

**Verified on the live API (throwaway database)**
- A student cannot evaluate, list submissions or return one (403 "Insufficient role permissions").
- Another tutor cannot list, read, evaluate or return a submission (403), and the first tutor cannot touch the other tutor's.
- Marks: negative → 400, above the maximum → 400 ("cannot exceed maximumMarks"), non-numeric → 400, missing → 400, feedback over 4000 → 400.
- An IN_PROGRESS or RETURNED submission cannot be evaluated (400).
- An evaluated submission cannot be evaluated again (400).
- Drafts are invisible to the student; published results show marks and feedback with `privateNotes` null.
- A student cannot read another student's submission status (403).
- A file still being scanned is refused (403 scanStatus).

**Verified in the browser**
- Another tutor sees "not authorised" on the review, evaluation and assignment pages, no content from them, and no evaluation form. In the history, nothing of the first tutor's appears.
- Roles other than tutor are sent away from every new route.
- A published evaluation shows to the student with marks and feedback, and the private note does not.
- No signed link or storage host appears in the page source.

**Found, not fixed:** E1, E2, E3, E4, E9 above.

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit (vitest) | 187/187 (24 new in `tests/evaluation.test.ts`: marks limits, strict number parsing, percentage, request body, who can be evaluated, revision eligibility, file types and errors, counts and filters, history rules) |
| Production build | compiled; the seven new routes are listed |
| Mocked browser suite, new `tutor-evaluation.spec.ts` | 65/65 (queue and dashboard counts and filters, empty and error states, review page, written answer as text, deep link, other tutor's work refused, attempt history, attachments open / download / scan / missing / no copy, marks validation, feedback limits, headings, confirmation and cancel, exact request body, success only after the API answers, server refusal and 500 keep the work, double click, already evaluated, blocked states, revision flow and its blocks, history filters and detail, role protection, session expiry, sidebar highlight, no overflow at 360, 768 and 1280 px on 8 pages) |
| Whole mocked suite | 287 passed, 54 skipped (the real-API suites, which need a database), 0 failed |
| Real API, new `tutor-evaluation-seeded.spec.ts` | 9/9, but over two invocations. The suite publishes one evaluation and requests one revision. After the fix described below, tests 1 to 7 passed in one run and test 8 hit the sign-in throttle ("We could not check your session"); tests 8 and 9 then passed when re-run alone on the same data |
| Earlier real-API suites, re-run on a fresh database | account 9/9, analytics 2/2, tutor 9/9, student 7/7, exam 4/4, real-api 7/7, tutor-courses 7/7 (the exam suite failed once only because my script had not run its separate exam seed; it passed 4/4 after seeding) |
| `.next/static` secret scan | 84 files checked for the three secret values in the local environment files and for the text `service_role`: 0 hits |

Two defects in my own code were found by the real-API run and fixed: the "Evaluation published" confirmation vanished because the cache refresh swapped the form out before its success handler ran (now the confirmation is held by the parent and the refresh is not awaited), and a test used an ambiguous locator.

Not tested because the backend cannot do it: saving a draft, completing a draft, and opening a real stored file.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-010-{dashboard,pending,assignment,review,evaluate,confirm,published,revision,history,evaluation}-{desktop,mobile}.png` (1440 px and 390 px; no page-level overflow on mobile). I looked at the review page (desktop) and the evaluation form (mobile); both are laid out correctly.

## 8. Definition of done

- [x] Assigned submissions display correctly
- [ ] Authorised attachments open securely: the page requests a short-lived link per click and never shows it, but any signed-in user can fetch the same link (E3) and no real storage exists (E4)
- [x] Tutors can review student work (answer, comment, attempts, history)
- [x] Marks validation works (page and server)
- [ ] Feedback can be saved: only together with publishing; a draft cannot be saved safely (E1)
- [x] Evaluation publishing works
- [x] Revision workflow works at the API; eligibility is guarded only on the page (E2), no deadline (E6)
- [x] Historical evaluations are preserved: nothing edits or deletes them, and the database allows one per submission
- [x] Student results respect release rules (drafts hidden, private notes removed, verified)
- [ ] Cross-tutor access is blocked: verified for assignments, submissions, evaluation and history; not for files (E3), and it relies on the self-declared course link (E9)
- [x] Loading, empty, error, unauthorised and expired-session states
- [x] Desktop and mobile layouts
- [x] TypeScript checks and production build pass
- [x] Test report and screenshots submitted

## 9. Recommendation and next sprint

Run a backend sprint before EDU-WEB-011: edit/publish for an existing evaluation and a 409 instead of 500 (E1); revision eligibility on the server (E2); an authorisation check on resource downloads (E3); the real private bucket, which needs your approval, with the upload insert fix (E4); admin-approved tutor-to-course assignment (E9); and tutor list/history endpoints with student names (E5, E8). After that, the page can add draft saving without further design changes.

Next sprint: **EDU-WEB-011, Tutor Live Class Scheduling, Calendar & Session Management.** Earlier findings say the backend has no class or session model, so it will start with a gap report.
