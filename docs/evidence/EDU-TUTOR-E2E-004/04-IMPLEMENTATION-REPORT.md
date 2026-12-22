# EDU-TUTOR-E2E-004 — Implementation and test report

Status words: **PASS** (run and passed), **FAIL** (run and failed), **BLOCKED** (cannot run without something outside this sprint), **NOT TESTED** (not run). All E2E-004 work is **uncommitted** in the working tree. Committing it was not approved. Nothing was pushed, deployed or applied to production.

## Recovery point (resume directive)

| Item | State when resumed |
|---|---|
| Commit `b117ecb` (E2E-002 + E2E-003) | Local only, 1 ahead of `origin/main`, not pushed |
| E2E-004 changes | Uncommitted. Preserved, not reset or stashed |
| ADMIN-USERS-002 changes | Uncommitted and not mine. Preserved and excluded from every commit |
| Baseline worktree (A = `8b78c44`) | Web build failed with "Could not find the Next.js package". Turbopack refused a `node_modules` junction that resolves outside the worktree. **Fixed in isolation:** the junction was replaced by a real copy of `apps/web/node_modules` from the identical lockfile. The original project's dependencies are unchanged, and the worktree has its own `.next`. Baseline build: **PASS**. |
| Throwaway PostgreSQL | Was down after the break. Restarted on its existing data directory (127.0.0.1:55437); no data lost |

## Changes in scope

### 1. Report card: empty subject table (root cause fixed)

- **Root cause.** `LearningAnalyticsRepository.build()` returned a hardcoded `subjectBreakdown: []`. Assignment rows also carried no subject, so nothing could be grouped by subject.
- **Fix.** Subjects now come from real records:
  - lesson → module → course → `courses.subject_id`
  - set work → course → subject
  - an examination's own `subject_id`, or its course's subject
  - The lookup runs at most **3 statements** with array binds, whatever the number of students. There are no per-student queries.
- **Courses without a subject** are counted (`coursesWithoutSubject`) and the card says so. They are not given an invented subject.
- **No blended score.** Per the management decision, the report card no longer returns or shows `overallPerformanceScore`, `overallGrade` or `overallCategory`. The same applies to the PDF.
- **Kept unchanged:**
  - The parent card still hides marks unless the tutor publishes them.
  - The tutor card lists only the subjects the tutor teaches.
- **Tests:**
  - `subject-breakdown.spec.ts` (5 unit tests)
  - `report-card.spec.ts` (in-memory build through the repository)
  - Lifecycle E2E §12. For each subject row it checks completion against `student_course_progress ⨝ courses.subject_id`, and the marks average against published evaluations.
- **Views verified:** Tutor (API + Playwright mock), Student (API), Parent (API: subjects present, all marks hidden by default).
- **Open item (not changed).** The analytics **dashboard** overview still shows an overall performance score. The decision was worded for the report card. The owner should decide whether it also covers the dashboard.

### 2. Student Attendance page (did not show recorded attendance)

- **Root cause.** The web page showed a fixed "not recorded yet" message. There was no student-facing attendance endpoint.
- **New `GET /api/v1/students/me/attendance`:**
  - Roles: STUDENT, TUTOR, TEACHER (Learn Mode).
  - Reads only the caller's own rows. It takes no student id, so a foreign id returns 400.
  - Paged: 20 by default, at most 50.
  - Returns the summary, a by-course table and the class list. The rate is `(present + late) / marked`, and null when nothing is marked.
  - Tutor notes are never returned.
- **Web:** the new `MyAttendanceSection` has stat cards, a by-course table, a paged class list, and empty and error states with a retry. The overview gained an attendance-rate card.
- **Tests:** `student-attendance.spec.ts` (4); lifecycle §11b (totals equal the DB rows, own classes only, no notes, `?studentId` 400, `limit=500` 400, parent 403, null rate); Playwright mocked (3 new).
- **Gap (not changed).** The **parent** attendance provider is still a `NOT_INTEGRATED` stub.

### 3. Group-class seat clash

- `joinGroupSession` now locks both the class and the student (advisory locks in sorted key order, so there is no deadlock).
- After the capacity check, it rejects a join that overlaps another non-cancelled class the student is in, with **409** "You already have a class at this time".
- A class that ends exactly at the start time does not clash.
- Lifecycle §10 tests the clash (409, seat count unchanged), the back-to-back case (201), then leave and cleanup.

### 4. Duplicate API route

- `ClassesController` had two `@Post()` handlers on the same path. bf17ab2 added `book` above the older `create`, so `create` was unreachable.
- The dead `create` was removed and `book` kept, with no behaviour change.

### 5. Privacy (management decision: name and academic ID only for tutors)

- **Attendance register.** For a tutor, the fallback display name for a student without a name was their **email address**.
  - It now falls back to the academic ID, otherwise "Student", and email is no longer selected for tutors.
  - Admins keep the email fallback.
  - Lifecycle §11 covers both branches.
- **Tutor student profile** (`GET /tutor/students/:id`). Now returns `student {name, academicId}` only, read after the access check.
  - The page shows Name and Academic ID, and states that contact details (email, phone, parent details) are not shown to tutors.
- Public tutor profiles: no student data was added.

### 6. Defects found by the regression runs and fixed

| Defect | Evidence | Fix |
|---|---|---|
| A student's first profile page answered **500**. Two concurrent `getOrCreateStudentProfile` upserts lost a race on unique `user_id` (P2002). | New DB test: 15 users × 8 concurrent calls. **FAIL on A** (`race-test-A-unfixed.log`), **PASS on B** | Catch P2002 and return the row the other request created |
| The **live-classes** browser test failed on B with a real page error. E2E-003 added the attendance register to a started class's details page, and this spec's mock had no register route. | `live-classes.spec.ts`, B only | The spec answers the register route with the API's shape and asserts the register is shown. `errors == []` is still required. |
| A tutor could **enrol as a learner on a course they teach**. This was exposed by Learn Mode and found through the stale `course-discovery` DB spec. | Lifecycle §6 (403 and no row created); `tutor-own-course.spec.ts` (3) | `EnrolmentService.assertNotTeachingCourse` → 403 |

## Test results (B = working tree)

| Suite | Result |
|---|---|
| API `tsc --noEmit` | **PASS** (0 errors) |
| Web `tsc --noEmit` | **PASS** (0 errors) |
| API jest: learning-analytics + attendance | **PASS** 7 suites / 33 tests |
| API jest: enrolments | **PASS** 4 suites / 13 tests |
| API DB: students-dashboard | **PASS** 5/5 (the race test fails on A, as intended) |
| Web vitest: E2E-003 + E2E-004 files | **PASS** 15 |
| API lifecycle E2E on fresh DB `e2e004_b` | **PASS 223/223** |
| Migrations 0037/0038 re-apply and rollback (local) | **PASS**; 0037 rollback finding confirmed (see `07-…`) |
| API jest: full default suite | **PASS** B: 104 suites, 462 tests, 0 failures (A: 1 failure, fixed in `b117ecb`) |
| Web vitest: full suite | **PASS** B: 59 files, 562 tests, 0 failures (A: 547, 0 failures) |
| Web `tsc` after the spec fixes | **PASS** |
| API DB suites, one fresh DB each | **FAIL**: B has 385 passed and 13 failed. **None is caused by E2E-004.** 8 are ADMIN-USERS-002 (unresolved, its owner), 5 are test environment (`education_levels` seed missing), 1 is an existing baseline failure (`course-ai` key list). E2E-004 **fixed** 3 A failures (Learn Mode drift, and the tutor self-enrolment defect). See `05-…`. |
| Playwright full suite | **FAIL**: B has 46 failed. 42 are existing baseline failures, identical on A. Of the 4 B-only failures, 3 were fixed and pass on rerun; 1 is a defect in another sprint's untracked spec, left unchanged. See `05-…`. |
| Real-API browser specs (`*-seeded`, `*-real`) | **NOT TESTED** in this run (gated by environment variables; skipped on both sides). The same flows are covered at API level by the lifecycle E2E (223/223). |

## Security, performance, memory and concurrency review

- **RBAC/ABAC/IDOR:**
  - The new student route takes no foreign id.
  - Tutor reads check ownership first.
  - Cross-role checks (parent 403, `?studentId` 400) are in the lifecycle E2E.
- **Tenant isolation:** no new cross-tenant read. The new queries filter by the caller's own id or by class ids already authorised.
- **DB constraints:**
  - The unique `(live_class_id, student_id)` on attendance is relied on.
  - The profile race is answered from the unique key.
  - 0038 still lacks FKs and RLS (see `03-…`).
- **Query efficiency:**
  - Subject lookup: at most 3 statements per request, also for many students.
  - Attendance: 3 statements (groupBy, by-course aggregate, one paged list).
  - No N+1 queries were added.
- **Memory and resources:**
  - The new React code adds no `setInterval`/`setTimeout`, no `addEventListener`, and no subscriptions.
  - Requests go through React Query, which cancels and garbage-collects them on unmount.
  - No media, video or audio code was touched.
- **Concurrency:**
  - Seat and clash checks run under one sorted advisory lock.
  - The profile race is fixed.
  - Enrolment has no Idempotency-Key. This is carried over and not introduced here.
- **Pre-existing finding (not changed; owner decision).** Tutor `studentCandidates` search matches any active student by an email substring.
  - It lets a tutor confirm whether an email belongs to a student, including students not assigned to them.
  - Recommendation: exact-match only.

## Acceptance gates still open (the sprint is NOT complete)

| Gate | State |
|---|---|
| 42 baseline browser failures (the "44" in the brief) | **Classified, not fixed.** Each fails identically on A, so none was caused by E2E-002/003/004. Fixing them means deciding, case by case, whether the spec or the app is right (for example, should the sidebar landmark be "Student navigation" or the i18n label "Student Main"?). That needs product input and was not started, so that no spec is changed just to pass. |
| `admin-queues.spec.ts` timeout test | Defect in an untracked spec from other work (17 s delay against a 25 s client timeout). Owner to fix. |
| ADMIN-USERS-002 DB failures (8) | Unresolved; that work's owner. Includes a real gap: the admin created by the new bootstrap cannot be reset by `reset-admin-password`. |
| `course-catalogue-item` DB spec | Needs a seeded `education_levels` row; test-environment fix to decide (seed in the spec, or run the catalogue seed in the harness). |
| Dashboard "overall performance" | The report card no longer blends subjects. The analytics dashboard still shows an overall score. Needs an owner decision. |
| Parent attendance | The provider is still a `NOT_INTEGRATED` stub. |
| Academic IDs | Created on the student's first profile visit, not at registration. Product decision. |
| Tutor student search by email substring | Pre-existing privacy finding; recommend exact match. Owner decision. |
| Production migrations | NOT READY (see `07-…`). |
| Commit of E2E-004 | **Not approved.** All E2E-004 work stays uncommitted. |

## Changes made in the resume session (2026-12-21)

- Two of my own new browser tests corrected (request filter limited to API calls; 5xx shown in the platform's standard wording). The intent of both is unchanged, and no assertion was removed without an equivalent replacement.
- `live-classes.spec.ts`: register mock added; the test now also asserts the register is shown.
- Docs PNGs rewritten by Playwright were restored from the pre-run backup.
- Migrations 0037/0038: re-apply, rollback and re-apply run on a throwaway DB (dropped afterwards).
