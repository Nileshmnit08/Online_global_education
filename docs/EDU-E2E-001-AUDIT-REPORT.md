# EDU-E2E-001: Baseline Audit Report

Audit date: 2026-12-15. Code: `main` at 62e5446 plus the uncommitted EDU-WEB-037 changes. Scope: `apps/web` and `services/api`. The other folders under `apps/` were not audited.

No application code was changed for this audit.

## Verdict

**The requested lifecycle cannot be completed today.** Individual classes, assignments with text answers, and timed exams work through the API. Group classes, attendance, individual and group academic reports, file attachments, and parent access to exam results do not exist or do not work. Tutors have no screen to create assignments or exams.

The audit also found defects in features that do exist, several of which affect marks or student data.

## How this was verified

1. Reading the controllers, services, repositories, Prisma schema and migrations.
2. Running the teacher-and-four-students workflow against the built API on a throwaway PostgreSQL database with all repository migrations. Full output: [EDU-E2E-001-API-EVIDENCE.txt](EDU-E2E-001-API-EVIDENCE.txt).

Limits:

- Nothing was checked against the production database or production site. Whether the class tables (migration 0033) are applied there is not confirmed.
- Frontend status comes from reading pages and existing tests. No new screenshots were taken at this stage.
- The probe published its two test courses directly in the throwaway database, because its placeholder lesson had no content and the publish check correctly refused it.

## Defects found

All were reproduced through the API unless marked "code".

| ID | Severity | Defect |
|---|---|---|
| D1 | Critical | **A saved draft grade can never be released.** After `publish:false`, releasing returns 500. The database allows one evaluation per submission, and the code always inserts a new one. |
| D2 | Critical | **Exam marking guidance reaches students.** `sampleAnswer`, `keywords`, `modelAnswer` and any other unrecognised field in a question's data are sent with the paper. The server removes a fixed list of names (`rubric`, `acceptedAnswers`, `correctValue` and others) instead of sending only safe ones. |
| D3 | Critical | **A tutor can release the result of an exam still being taken.** The student is recorded as 0, FAIL, and can no longer submit. A result can also be released before written answers are marked (probe: 10/40, FAIL). |
| D4 | High | **A tutor can assign work to any student on the platform.** Alpha targeted a student who is not on the course, and that student received the assignment. |
| D5 | High | **A tutor removed from a course keeps access to its work.** The removed tutor still read 7 submissions. Creating an assignment grants permanent access (code: `assertCanManageAssignment`). |
| D6 | High | **A withdrawn student can still submit** individually assigned work, and still sees the exam listed. |
| D7 | High | **Parents cannot see progress analytics even when permitted.** The check looks for permission codes that parents are never given. A relationship with no permission records at all is allowed through (code). |
| D8 | Medium | **Submission rate is wrong on student reports.** It shows 100% while an assigned worksheet was never opened. Tutor screens explain this limitation; the underlying figure is the same. |
| D9 | Medium | **A double-click can create two resubmissions**, using up allowed attempts. Two simultaneous exam submits both return success. |
| D10 | Medium | **An attempt that was never submitted can be "returned for correction".** |
| D11 | Medium | **Attachment upload fails with 500**: the code writes a resource status the database rejects. Even with that fixed, confirming an upload returns "file storage is not available yet". |

D2 to D4 need an approved tutor account to exploit, and there is no authoring screen, so only direct API calls reach D2 and D3.

## Feature status

"Tests" lists the existing automated tests for the area.

| Feature | Status | API | Database | Security controls | Tests | Missing / dependencies |
|---|---|---|---|---|---|---|
| Account provisioning | Works; invitations are not delivered | `admin/users`, `identity/register` | Yes | Role-checked; public admin registration refused | account specs, `admin-accounts` e2e | Invitation delivery reports `NOT_CONFIGURED`: needs an email provider |
| Tutor approval and course assignment | Works | `admin/tutors/:id/approve`, `admin/courses` | `tutor_subject_expertise`, group tables | Tutor cannot self-assign (403) | admin and tutor specs | One tutor per course in the admin screen |
| Tutor–student relationship | Derived from course assignment plus enrolment | `tutors/me/students` | No direct table | Unrelated tutor and student refused | `tutor-scope.spec` | No "my assigned students" narrower than the course |
| Enrolment | Works | `enrolments/courses`, `admin/enrolments` | Yes | Own-record only | enrolment specs | — |
| Individual classes | Works, with screens | `tutors|students|admin/*/classes` | `live_classes`, participants, events | Others get 404; conflicts refused | `classes.db`, `classes-access.db`, seeded e2e | Tutor must publish availability first |
| Group and small-group classes | **Missing** | One `studentId` per class | Participants table can hold several students | — | none | Code change in classes, notices, reminders, parent views, screens |
| Reschedule / cancel / complete | Works | Yes | Event history kept | Owner only; reason recorded | class specs | — |
| Meeting link | Tutor pastes an https link; none is invented | `meeting-link` | Yes | Hidden outside the join window and after withdrawal | class specs | No video provider, no join/leave tracking |
| Attendance | **Missing** | No route (404) | `live_class_attendance` exists but is unused and records only join times | — | none | Needs a schema change; see data model review |
| Exam and question bank authoring | API only | `question-banks`, `examinations` | Yes | Targets limited to the course | assessment specs | **No tutor screen** |
| Exam taking | Works, with screens | start, answers, submit | Attempts, snapshots | Other students refused; server deadline; answers survive refresh; same attempt on restart | `exam-seeded`, `student-exposure.spec` | D2 |
| Exam marking and release | API only | evaluate, publish-result | Yes | Other tutors refused | assessment specs | No screen; no list of all attempts; no per-answer feedback; D3 |
| Assignment creation | API only | `assignments` | Targets, resources | Course-scoped | assignment specs | **No tutor screen**; D4 |
| Submission | Works for text, with screens | draft, submit, resubmit | Attempts kept | Cross-student refused; late rule enforced | `assignment.test`, seeded e2e | D6, D9, D11 |
| Grading | Works with a single mark, with screens | evaluate, return | `assignment_evaluations` | Other tutors and students refused; private notes hidden | `evaluation.test`, `tutor-evaluation-seeded` | No rubric; a released grade cannot be corrected; D1 |
| Individual academic report | **Partial** | `analytics/...` | No report storage | Tutor limited to own courses | analytics specs | Student has a print view of live figures. No tutor-facing report, snapshots, attendance or recommendations; D8 |
| Group performance report | **Partial** | `analytics/tutors/me/courses/:id` returns per-student overviews | — | Unrelated tutor and students refused | analytics specs | No averages, topic strengths, completion summary or screen |
| Parent access | **Partial** | `parents/me/...` | Relationship, permissions, consents | Unrelated and revoked parents refused; no self-escalation | parent specs | Exam results, attendance and progress return `NOT_INTEGRATED`; no screen for a student to share more; D7 |
| Notifications | Partial | `students/me/notifications` (used by all roles) | Yes | Own inbox only | notification specs | Tutor is not told of submissions; parent inbox empty; no email or push; reminders created when the inbox is viewed |
| Authentication and roles | Works | — | Yes | No token 401; suspension ends the session at once | identity specs | — |

## Observations that are not defects yet

- A parent who requested the link can activate it as soon as the student accepts, without the student's separate confirmation step. The acceptance is the student's consent; confirm that this is intended.
- The class list for a tutor removed from a course still shows its classes. Joining is blocked by the eligibility check (code); the history remaining visible may be intended.
- Common assignments and exams belong to one course. Grade 6 and Grade 7 students can only share one if they are on the same course.

## Test records (throwaway database, destroyed after the run)

Accounts: `tutorAlpha`, `tutorBeta`, `studentA`–`studentE`, `parent1`–`parent3`, `admin`, all `@example.test` with a random password that was not recorded. Courses: "Mathematics Foundations" (Alpha; students A–D) and "Other Mathematics" (Beta; student E). Identifiers change every run; the last run's values are in the evidence file.

## Regression baseline

Run on this same code at the end of EDU-WEB-037, not repeated for this audit:

| Suite | Result |
|---|---|
| API type check and Jest with database tests | 92 suites, 386 tests passed |
| Web type check and unit tests | 345 passed, 2 skipped |
| Web and API builds | passed |
| Playwright, mocked | 532 passed, 179 skipped (need seeded data) |
| Playwright, seeded against the real API (27 files) | 175 passed after two fixes |
