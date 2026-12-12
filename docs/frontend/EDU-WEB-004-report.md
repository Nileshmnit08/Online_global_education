# EDU-WEB-004 — Student Assignments and Submission Management

Date: 11 December 2026

## Status: NOT COMPLETE

The student pages are built and pass their tests. Students still **cannot submit work or upload files**
against the current database, because of defects in the backend and schema. These need a backend sprint.

| What a student can do today, on the schema as it is | |
|---|---|
| List, search, filter and sort assignments; read instructions and deadlines | Works |
| Open released marks and feedback, and submission history | Pages work, but no submission can be created |
| Save a draft or submit a written answer | **Fails (500)** |
| Upload a file | **Fails (500)**, and no file storage is connected |

## Prerequisite gate

| Prerequisite | Result |
|---|---|
| EDU-WEB-001 to 003 | Delivered. 002 and 003 are not complete because of backend defects |
| Assignment and submission APIs | Present, with defects B1–B9 |
| File storage | **Not ready.** `PRIVATE_STORAGE_BASE_URL` is not set, so upload and download addresses point to a placeholder host. No bucket was created |
| Ownership and authorization | Correct for submissions. **Not correct for files** (B8, B9) |

## What was built

| Route | Content |
|---|---|
| `/student/assignments` | Cards with course, subject, assigned and due dates, status, released marks, View and Submit; search; five filters; three sort orders |
| `/student/assignments/[assignmentId]` | Description, instructions, marks, late rule, attempts left, attachments, attempts so far, released feedback |
| `/student/assignments/[assignmentId]/submit` | Written answer, comment, file upload (progress, cancel, retry, remove), save draft, review step, confirmation with reference and time |
| `/student/submissions` | Submitted attempts, newest first, with marks only when released |
| `/student/submissions/[submissionId]` | Answer, comment, files, revision request, released marks, percentage and comments. Read only |

Components are in `apps/web/src/components/assignment/` (`FileUpload`, `FileRow`, `SubmissionForm`,
`TutorFeedback`); rules are in `src/lib/assignment.ts` and the upload in `src/lib/upload.ts`. The list,
cards, filters, details, confirmation and history named in the sprint live in the page files, not in
separate components. The old read-only detail page and the reused public-web assignment workspace were replaced.

Not available from the backend, and shown as such or left out: tutor name ("Not available"), per-assignment
allowed formats (the platform-wide list is shown), feedback files.

## Status mapping

No database values were added.

| Backend | Shown as |
|---|---|
| no submission | Not Submitted |
| no submission, or first-attempt draft, past `dueAt` | Overdue |
| `IN_PROGRESS` | Draft |
| `SUBMITTED`, `RESUBMITTED` | Submitted |
| `LATE_SUBMITTED` | Submitted late |
| `UNDER_REVIEW` | Under Review |
| `EVALUATED` | Evaluated |
| `RETURNED_FOR_REVISION` | Revision Required |

Filters: Pending = no submission, draft or returned (includes overdue, as on the dashboard). Submitted =
submitted, late, resubmitted or under review. Evaluated and Overdue as above.

The same labels and the profile time zone now apply to assignments on the dashboard and course pages.
If the profile has no time zone the browser's is used; the zone is always named.

## API mapping

All routes are under `/api/v1`, need a bearer token, and answer `{data, meta, error}`. 401 = no or expired token.

| Method and route | Request | Response `data` | Authorization | Errors |
|---|---|---|---|---|
| GET `/students/me/assignments` | — | assignments with `latestSubmission` (published evaluations only) | own targeted assignments | 401 |
| GET `/students/me/assignments/{id}` | — | assignment, `resources` (IDs and titles), `attempts` with files, evaluations, revision requests | targeted student | 403, 404 |
| POST `/assignments/{id}/submissions` | `writtenAnswer?` (≤50 000), `submissionComments?` (≤2 000), `files?` (≤50: `resourceId`, `fileCategory`, `displayName`, `sequenceNumber`; replaces all) | draft attempt | targeted student | 400 not open or no attempts left, 403, 500 (B1) |
| POST `/assignments/submissions/{id}/submit` | — | submitted attempt | owner | 400 late not allowed, 403, 409 not a draft |
| GET `/assignments/submissions/{id}/status` | — | attempt with files, published evaluations, revision requests | owner or admin | 403, 404 |
| POST `/assignment-uploads/initiate` | `title`, `fileName`, `mimeType`, `fileSizeBytes`, `resourceType` | `resource`, `upload{uploadUrl, requiredHeaders, expiresAt, storageKey}` | any signed-in user | 400 type or size, 500 (B3) |
| PUT `uploadUrl` (storage) | file bytes, `requiredHeaders`, no API token | — | signed address | storage errors |
| POST `/assignment-uploads/complete` | `resourceId` (the web app never sends `scanStatus`) | resource | uploader | 403, 404 |
| GET `/resources/{resourceId}` | — | resource with `signedDownload.downloadUrl` | **no ownership check (B9)** | 404 |
| GET `/courses/{id}`, GET `/users/me/profile` | — | course and subject names; time zone | existing rules | — |

Not used: POST `/assignments/{id}/start`, PATCH `/assignments/submissions/{id}`, POST `.../resubmit`
(new attempts go through the draft route, so the student reviews before submitting).

## Backend gap report

Confirmed with the real API on a throwaway PostgreSQL 17 built from the repository migrations. The three
constraints behind B1–B3 were also read from the live Supabase catalogue (read-only).

| # | Severity | Defect | Effect |
|---|---|---|---|
| B1 | Blocker | `assignment_submissions.student_id` references `students`, but the API writes the user ID | Every save and submit returns 500 |
| B2 | Blocker | `assignment_evaluations.submission_id` is unique, but publishing after a draft inserts a second row | A saved draft evaluation can never be published (500) |
| B3 | Blocker | `learning_resources` status check allows `DRAFT`, `READY`, `ARCHIVED`; the API writes `ACTIVE` | Every upload start returns 500. Other resource creation is likely affected too (from code, not tested) |
| B4 | High | Draft route ignores `allowResubmission` | "Resubmission disabled" can be bypassed. The web app does not offer it, which is not enforcement |
| B5 | Medium | An empty submission is accepted | The web app requires an answer or a file |
| B6 | High | Extension is not checked against MIME type | `archive.zip` declared as PDF is accepted |
| B7 | High | `complete` accepts a never-uploaded file and records it `CLEAN` | No upload verification or malware scan |
| B8 | Critical | A student can attach another student's resource | Access to others' work |
| B9 | Critical | `GET /resources/{id}` returns a signed URL to any student | Access to others' files |

Missing: file storage configuration; endpoint listing a student's submissions (the history page makes one
detail request per assignment with a submission); tutor name; allowed formats per assignment; feedback files.

Also seen: `GET /students/me/dashboard` returns 500 on its first call; `/identity/refresh` is rate limited,
and after many page loads in a short time a reload shows "We could not check your session".

**Do not connect real file storage until B8 and B9 are fixed.**

### Recommended backend sprint

1. B8, B9: ownership checks on attach and download.
2. B1–B3: reviewed migrations or service changes (needs your approval; no schema change was made here).
3. B4–B7: server-side validation.
4. Configure private storage, then test upload end to end.

## Security results

| Check | Result |
|---|---|
| Another student, tutor or parent reads a submission | Refused (403) |
| Another student opens, edits, submits or resubmits | Refused (403) |
| Anonymous access | Refused (401) |
| Student evaluates or returns work | Refused (403) |
| Unreleased marks, feedback, private notes | Hidden |
| Edit or resubmit a submitted attempt; submit twice | Refused (409) |
| Late, not-yet-open, attempt limit | Enforced |
| Executable, wrong MIME type, oversized | Refused |
| Mismatched extension, fake scan result, others' files (B6–B9) | **FAILED** |
| Server secrets in the browser bundle | 3 values checked in 42 files, none found |
| Storage upload carries the API token | No |

Supabase RLS, database schema and API code were not changed.

## Test results

| Run | Result |
|---|---|
| TypeScript | Pass |
| Production build | Pass |
| Unit tests | 79 / 79 |
| Browser tests, mocked API | 77 / 77 |
| Browser tests, real API (public pages, registration, four portals) | 7 / 7 |
| Browser tests, real API with seeded data | 7 / 7 (**with the B1 foreign key removed** from the throwaway database) |
| Backend behaviour probe | 33 passed, 9 failed (the failures are B1–B9) |

Qualifications:

- Upload success, progress, cancel and retry are tested only against a mocked API. Against the real API
  the upload fails, and the test checks that the page says so and keeps the written answer.
- The probe removed the B1 foreign key and the B3 status check in the throwaway database, after recording
  both failures, to test what lies behind them.
- One mocked test found that a double click on "Confirm submission" sent two requests. Fixed.
- No account, assignment or submission was created or changed on live Supabase.

## Screenshots

`docs/frontend/screenshots/edu-web-004-<name>-{desktop,mobile}.png` for `assignments`, `details`, `submit`
(real upload failure), `confirm`, `submitted`, `history` and `feedback`.

## Definition of done

| Item | State |
|---|---|
| Real assignments, search, filters, instructions, deadlines | Met |
| Permitted files can be uploaded | **Not met** (B3, no storage) |
| Written answers can be submitted | **Not met** on the current schema (B1) |
| Backend-confirmed submission, history, released feedback | Built and tested; blocked in real use by B1 |
| Marks protected, student isolation | Met for submissions; **not met** for files (B8, B9) |
| Upload security tested | Tested; **failed** (B6–B9) |
| States, responsive layout, TypeScript, build, screenshots, report | Met |

Nothing is committed.
