# EDU-E2E-002: baseline audit and remediation plan (Gates 1 and 2)

Date: 2026-12-15. This is a read-only audit of the current working tree on `main`, which is also pushed as branch `release/edu-e2e-002` (commit `21ff4d4`, not merged). No code was changed for this document.

## 0. Where the sprint stands

This brief arrived after defects D1–D11 had already been worked on, under the earlier EDU-E2E-002 instruction (local changes, tests and reports). That work is recorded in `docs/EDU-E2E-002-REMEDIATION-REPORT.md`:

- a real-database test that failed 13 of 13 before the fixes and passes 13 of 13 after;
- the full API suite: 93 suites and 401 tests passing;
- web tests: 345 passed, 2 skipped;
- mocked Playwright: 537 passed, 0 failed, 179 skipped;
- 12 relevant seeded Playwright suites passing.

The user then said "git push". The commit went to a release branch, because pushing `main` deploys to live, and live does not yet have migrations 0033 to 0035.

So this audit does two things:

1. It re-checks D1–D11 against this brief's stricter requirements and lists what still falls short (section 2).
2. It audits the missing capabilities, which have not been touched (section 3).

## 1. Environment facts

| Item | Finding |
|---|---|
| Migration 0033 in the isolated test database | **Applied.** The throwaway PostgreSQL applies every file in `infra/database/migrations` in order, and the class database specs that need 0033 pass. Its production status is not inferred here. |
| Migrations 0034 and 0035 | In the repository; applied in the test database only. |
| Test database | Embedded PostgreSQL on port 55437, local and disposable. |

## 2. D1–D11 against this brief

**Status key:**
- **Met:** done and covered by a test.
- **Gap:** a requirement in this brief that is not met yet.

| ID | Status | What the brief adds that is not yet met |
|---|---|---|
| D1 | FIXED | **Met:** one evaluation row is kept, with the same ID; the release changes it from draft to released; a released grade cannot be overwritten; draft feedback stays private. **Gap:** "history retained". Earlier draft values survive only in the audit log (`previousData`), not as versioned evaluation rows. That is enough for an audit trail, but there is no per-version history screen. |
| D2 | FIXED | **Met:** an allowlist covers every student exam endpoint (`start`, `examination-attempts/:id`, `submit` and `result` all go through `sanitizeAttemptForStudent`; saving an answer returns no question data). **Gap:** there is no test that a *tutor* still receives marking guidance from `GET /examinations/:id` and `GET /questions/:id`. That needs adding. After the exam window closes and the result is released, the full question, including any model answer, is shown to the student. This is the existing "answers released" rule. |
| D3 | FIXED | **Met:** release is refused during the exam, before submission, and while marking is pending; marks are unchanged by repeats; no duplicate result row. **Gap:** a repeat release now returns **409**. The brief says "idempotent", so you need to decide whether a repeat should instead return the existing result with 200 (decision Q5). |
| D4 | FIXED | Met. Each target is checked on the server: an individual student must be enrolled, a group must belong to the course, and a course target must be this course. |
| D5 | FIXED | **Met:** access depends on the tutor's current course assignment; co-teaching through group instructors and group subjects is kept, because all three assignment sources are checked. **Gap:** admin access to historical records is through the existing admin role and is not tested here. |
| D6 | FIXED | **Met:** starting, saving and submitting assignments, and starting exams, require current enrolment. Lists hide course work after withdrawal, but work already handed in stays visible. **Gap:** an exam attempt that is *in progress* when the student withdraws can still be answered and submitted. The brief says "start or continue" (decision Q6). |
| D7 | PARTIAL | **Met:** a missing permission means denied, revocation is checked on every request, and analytics show marks only with the matching permission. **Gaps:** (a) the default grants on verification still include `VIEW_PROGRESS`, which conflicts with "default OFF"; (b) permission changes record no actor (the `guardian_access_permissions` table has `granted_at` and `revoked_at` but no `granted_by` or history); (c) students have **no screen** to grant or revoke sharing, so `VIEW_ASSIGNMENTS` and `VIEW_RESULTS` can only be set through the API. |
| D8 | FIXED | **Met:** the submission rate counts work that is due but never opened, and cancelled and non-applicable work is left out. **Gap:** the seven-state breakdown in the brief (not assigned, assigned but not opened, in progress, submitted, awaiting evaluation, evaluated, released) is not exposed as one report. The data exists, but this belongs in the report work (Stage 7). |
| D9 | FIXED | **Met:** conditional state changes plus the existing unique constraints give one transition per action, and duplicate requests get 409. **Gap:** two pairs of writes are not in one transaction (release a grade, then mark the submission evaluated; claim an exam release, then write the result). |
| D10 | FIXED | Met. A submission can be returned only from a handed-in state, and only once. The history is kept. |
| D11 | PARTIAL / BLOCKED | **Met:** the 500 is gone, and an unconfirmed file cannot be attached. **Blocked:** real uploads need a storage provider, a bucket and virus scanning. Paid activation needs approval (decision Q7). **Separate finding:** the general content upload still accepts a scan status supplied by the browser. |

## 3. Missing capabilities

### 3.1 Group and small-group classes: not supported

- **Data model.** `live_class_participants` can hold any number of students per class: rows are `(live_class_id, user_id)` with a role, and the pair is unique. **No schema change is needed** for multi-student classes.
- **Service (`classes/classes.service.ts`).** One student is assumed throughout:
  - `pair()` resolves a single `studentId`;
  - `classEligibility(tutorId, studentId, courseId)` checks one student;
  - the conflict check in `open()` and `assertOpen()` locks and checks the tutor and one student;
  - `reschedule` and the join check find *the* student with `participants.find(role === 'STUDENT')`;
  - the list shape returns `student: {id, name}`;
  - the create DTO has `studentId?: string`;
  - `class-notices.ts` already loops over all participants, so notifications are ready for groups.
- **Web.** The class create, manage, list and detail screens, the parent classes page and the calendar all assume one student.
- **What multi-student support involves:**
  - `studentIds[]` on create, with eligibility and conflict checks for each student;
  - one transaction that locks the tutor and every student;
  - a list shape of `students: []`, kept backward-compatible by also returning `student` for one-to-one classes;
  - rescheduling that checks everyone;
  - join eligibility for each participant;
  - parent class view for each child;
  - the web create and detail screens.
- **Policy questions** (Q2): what happens when one student in a group is no longer eligible, and whether students can book group classes.

### 3.2 Attendance: not supported, and needs a schema decision

- `live_class_attendance` (migration 0001) stores *join sessions*: `joined_at NOT NULL`, `left_at`, `duration_seconds`. It has no status (Present, Absent, Late, Excused), no record of who marked it, no correction history, and no unique row per student per session. Nothing reads or writes it today.
- The tutor attendance screen says "Attendance is not recorded yet". The parent attendance provider is a stub that returns `NOT_INTEGRATED`.
- **A migration is required** to meet the brief: per-student status, marked by and when, corrections kept, and a network failure never recorded as absence. See decision Q3 for the options.

### 3.3 Tutor authoring and marking screens: missing

| Workflow | API | Web screen |
|---|---|---|
| Create an assignment (course, targets, instructions, deadlines) | `POST /assignments`, `/publish` | **None** |
| Review and grade assignment submissions, request revision | Yes | Yes (`/tutor/assignments/*`, `/tutor/submissions/*`) |
| Question bank and questions | `question-banks`, `questions` | **None** |
| Create, publish or cancel an examination (marks, timing, attempts) | `POST /examinations`, `/publish` | **None** |
| Mark written answers | `pending-evaluations`, `evaluate` | **None** |
| Release exam results | `publish-result` | **None** |

All the APIs needed exist. No new authoring endpoints are needed.

### 3.4 Reports

- **Individual (tutor):** `/tutor/students/:id/{progress,assignments,examinations,activity}` exist and use analytics computed from records, with course scope. Attendance is not available (3.2). Pending and missing work is partly shown.
- **Group:** `/tutor/performance/courses` and `GET /analytics/tutors/me/courses/:courseId` give course-level figures. There is no group report that shows per-student comparison together with pending and not-assessed indicators in one view. Topic strengths are only shown where topic assessment data exists, which today it largely does not.

### 3.5 Parent academic integration

| Area | API | Parent web |
|---|---|---|
| Assignments | Real (`ParentAssignmentsService`, needs `VIEW_ASSIGNMENTS`) | Yes |
| Classes | Real (`ParentClassesService`, needs `VIEW_ENROLMENT`) | Yes |
| Released exam results | **Stub** (`DefaultAssessmentSummaryProvider` returns `NOT_INTEGRATED`) | "Not connected yet" |
| Learning progress | **Stub** (`DefaultLearningProgressProvider`) | Monitoring dashboard shows nothing |
| Attendance | **Stub** (needs 3.2) | Not available |
| Reports | None | "Coming soon" |
| Student sharing controls | `PUT /parents/me/children/:studentId/permissions` exists | **No screen** |

## 4. Remediation plan (Gate 2)

The whole scope is too large to verify as one change. I propose independently testable sub-sprints under EDU-E2E-002, each with its own tests, regression and report, stopping for approval at each boundary.

| Sub-sprint | Content | Schema | Depends on |
|---|---|---|---|
| **002-A** (follow-ups to the existing fixes) | Test that tutors still get marking guidance; repeat release behaviour (Q5); block continuing an exam after withdrawal (Q6); wrap the two write pairs in transactions; make exam answer saves conditional on the attempt state | None | — |
| **002-B** (parent permissions) | Defaults per Q1; record who changed each permission and when (Q4); student sharing screen (grant and revoke for each permission) | Per Q4: none, or a small migration | Q1, Q4 |
| **002-C** (tutor authoring) | Assignment creation screen (course, individual, selected or all eligible students, groups); question bank and exam builder; marking of written answers; result release screen | None | — |
| **002-D** (group classes) | Multi-student classes in the service and web, as listed in 3.1 | None | Q2 |
| **002-E** (attendance) | Attendance migration (test database only until approved) and service; tutor record and correct screen; student and parent views | **Migration** | Q3, 002-D |
| **002-F** (reports and parent integration) | Parent results and progress providers from real records; parent exams page; individual and group reports with the seven-state breakdown; parent attendance (after 002-E) | None | 002-B, 002-E |
| **002-G** (acceptance) | Four-student scripted end-to-end run on the isolated database, through the real API and screens; full regression; final report set | — | All of the above |

**Suggested order:** 002-A, then 002-C, 002-B, 002-D, 002-E, 002-F, 002-G. 002-A and 002-C need no decisions and no schema change, so they can start as soon as you approve.

## 5. Decisions needed

- **Q1. Default parent permissions on verification.** Today these are granted automatically: `VIEW_PROFILE`, `VIEW_ENROLMENT`, `VIEW_PROGRESS` and `RECEIVE_NOTIFICATIONS`. The brief says academic sharing defaults to OFF.
  - Should `VIEW_PROGRESS` stop being granted by default for new links?
  - Should existing links be left unchanged? (No bulk change to production data either way.)
- **Q2. Group class rules.**
  - Can only tutors (and admins) create group classes, or can students book them too?
  - If one student becomes ineligible (withdraws), should they be dropped from the class while it carries on for the others?
- **Q3. Attendance model.**
  - (a) Add attendance columns to `live_class_participants` (status, marked by, marked at) plus a history table; or
  - (b) a new `class_attendance_records` table with one current row per class and student, with corrections kept as new rows. Option (b) is recommended: it keeps invitation and attendance separate and keeps history naturally.

  Either way it is a new migration (0036), applied only to the test database until you approve.
- **Q4. Permission change audit.**
  - Reuse an existing audit log table, if one is suitable for guardian events; or
  - add `granted_by` and `revoked_by` columns plus a history table (a migration).
- **Q5. Repeat release of a result.** Keep 409 ("already released"), or return the existing result with 200? Neither creates duplicates or changes marks.
- **Q6. Withdrawal during an exam.** Should an exam attempt already in progress be allowed to finish after the student withdraws? The current code allows it.
- **Q7. File storage provider.** Choice of provider and approval of any cost. Until then, attachments stay unavailable with an explicit message.

## 6. Not proposed

- No duplicate services, tables or endpoints. Group classes reuse `live_class_participants`, and authoring reuses the existing assignment and exam APIs.
- No production migrations, data changes, configuration changes, paid services, commits, pushes, merges or deployments without separate approval.
