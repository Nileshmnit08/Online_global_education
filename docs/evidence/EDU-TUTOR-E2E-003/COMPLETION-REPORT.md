# EDU-TUTOR-E2E-003 — Completion report

**Status: PARTIALLY COMPLETE.** Everything built in this sprint passes its tests against a real PostgreSQL database and a real browser. Two gates are still not green:

- The full regression suites still fail, for reasons outside this sprint.
- The report card's per-subject section has no data behind it yet.

Both are listed for a follow-up sprint, EDU-TUTOR-E2E-004 (section 9).

Nothing has been committed, pushed, deployed or applied to the live database.

Date: 2026-12-18. All testing ran on a throwaway local PostgreSQL (embedded-postgres, port 55437) and the built API on localhost:3000. Live Supabase was never touched.

---

## 0. Standards gate

`docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md` do not exist. The sprint was reported BLOCKED. The owner then approved a waiver for this sprint: work proceeded against `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.

## 1. Implemented functionality

| Feature | API | Web | Evidence |
|---|---|---|---|
| Tutor attendance register (online, in person, group) | `GET/POST /api/v1/tutors/me/classes/:id/attendance`: own classes only, STUDENT participants only, no duplicate entries, at most 500 entries, 30 writes per minute | `components/classes/attendance-register.tsx` on the tutor class page once the class has started | lifecycle §11, browser 01–03 |
| Leaving a group class | existing `POST /students/me/classes/group-sessions/:id/leave`; new `canLeave` flag | "Leave group class" with confirmation on the student class page | lifecycle §10, browser 04–05 |
| Report cards, JSON and PDF | `/analytics/students/me/report-card`, `/analytics/parents/me/children/:id/report-card`, `/analytics/tutors/me/students/:id/report-card`, `/analytics/admin/students/:id/report-card`, each plus `/pdf` | `components/analytics/report-card.tsx` on student analytics → Reports, the tutor student profile, and the parent Reports page (it replaced "Coming soon") | lifecycle §12, browser 06–09, `sample-report-card-student1.pdf` |
| Tutor student attendance page | reads the tutor-scoped report card | shows the attendance rate from the registers (it used to say "not recorded") | browser 07 |
| CR-01: tutor certificates stay in the tutor portal | — | `learningPaths().certificatesHref` in both certificate pages; new route `/tutor/learn/certificates/[certificateId]` | browser 10 |
| CR-02: "View progress" opens on the right course | — | new `learningPaths().courseProgressHref(courseId)`; `AnalyticsProvider` reads `?courseId=` (UUID only) | browser 11, vitest |

## 2. Defects fixed

| # | Defect | Effect before | Fix |
|---|---|---|---|
| D1 | The uncommitted E2E-002 API code did not compile (7 tsc errors: `enrolment` model name, report-card field names) | The API could not build | Corrected the model and field names; tsc exits 0 |
| D2 | Group class creation and group slots passed the tutor **profile** id to `tutorCourseIds`, which expects a **user** id | No tutor could ever create a group class (403) | New `tutorEligibility()` in `classes/eligibility.ts` |
| D3 | A student holding a group seat could cancel, reschedule or rename the class for everyone | Anyone could break someone else's class | `assertMayManage`: 403, "leave the class instead" |
| D4 | A student could set the meeting link | Link hijacking | 403 for students |
| D5 | The group class view listed other seat holders | Leaked other students' identities | Shows "x/y seats" instead |
| D6 | No migration created `attendance_records` or `attendance_correction_audits` | Every attendance call returned 500 on databases built from migrations; this includes the already-committed admin attendance console | New `infra/database/migrations/0038_attendance_records.sql` (idempotent), plus a rollback script |
| D7 | The attendance register included the tutor as a "student" | The tutor could mark themself | Register is filtered to `participantRole = STUDENT`; submitting the tutor gets 400 |
| D8 | Admin attendance screens looked up the tutor's name with a profile id used as a user id | Tutor name shown blank or wrong | New `tutorNames()` maps profile → user |
| D9 | The global exception filter turned every non-500 HttpException without a code into INTERNAL_SERVER_ERROR | A rate limit (429) was reported as a server error | `code = HttpStatus[status]` |
| D10 | Report-card attendance counted EXCUSED as attended, and the tutor card counted classes from other tutors' courses | Wrong attendance rate | (PRESENT + LATE) / total, the same rule as the admin console; the tutor card is scoped to the tutor's own courses |
| D11 | The parent card ignored the VIEW_ATTENDANCE sharing permission | Attendance shown without consent | `attendance: null` unless it is shared |
| D12 | The tutor card included the student's email | Exposed contact details tutors see nowhere else | `studentEmail: null` for tutors |
| D13 | Report card attendance text claimed attendance was "not recorded" | Wrong on the screen | Points to the report card and the class registers |
| D14 | The report card said "No subject results recorded yet" even when marks exist | Misleading | States that per-subject results are not produced yet (see gap G1) |
| D15 | `file-sharing.spec.ts` parsed a relative URL with no base | One unit test always failed (pre-existing, committed in a4fc775) | Gave `new URL()` a base; the assertion itself is unchanged |
| D16 | Found in the pre-commit audit (2026-12-18): a booking could name any tutor's teaching service, so another tutor's private venue address could be copied into a class and the class linked to a service that is not its tutor's | Ownership gap on the venue address | `ownService()` accepts only the class tutor's own service (400 otherwise); lifecycle §10 checks this with a real service belonging to another tutor |
| CR-01 | A tutor's certificate "View" link went to `/student/certificates/...` | Tutor bounced out of their portal | As in section 1 |
| CR-02 | The progress link dropped the course | Analytics opened on all courses | As in section 1 |

## 3. Database and migrations

| Item | Status |
|---|---|
| `0038_attendance_records.sql` (new) | Applied on the throwaway DB. On a separate scratch DB: full apply of 0001–0038 PASS; re-applying 0037 and 0038 PASS (idempotent); rollback 0038 then 0037 PASS; re-apply after rollback PASS. `prisma migrate diff` shows no missing table, type or column. |
| `0037_group_and_offline_class_bookings.sql` (from E2E-002) | Same tests, all PASS |
| `services/api/prisma/seed-rbac-roles.sql` | Must be applied before `admin:bootstrap` works. Applied on the throwaway DB only. |
| **Live database** | **Not applied.** 0037, 0038 and the RBAC seed still need the owner's approval and a backup first. |
| Rollback | `0038_attendance_records.ROLLBACK.sql` (this folder) and `../EDU-TUTOR-E2E-002/0037_…ROLLBACK.sql` |

## 4. API and browser tests

| Suite | Result |
|---|---|
| Lifecycle E2E (`services/api/scripts/e2e/tutor-lifecycle.e2e.js`): real API, real DB, cross-checked against the DB | **198 / 198 PASS** (run mxsrrvit): `api-lifecycle-results.json`, `api-lifecycle-run.log` |
| Concurrency: 4 simultaneous joins for 2 seats | 201, 201, 409, 409; the DB holds exactly 2 seats |
| New API unit specs: eligibility, tutor attendance, report-card sharing, filter codes | 23 / 23 PASS |
| API jest, default run | 101 suites, 449 tests PASS, 0 failures (33 DB suites skipped without TEST_DATABASE_URL) |
| API tsc | exit 0 |
| Web tsc | exit 0 |
| Web vitest, including new `tests/tutor-e2e-003.test.ts` (11 tests) | 59 files, 558 PASS, 2 skipped |
| **Browser: real API + real DB** (`apps/web/e2e/tutor-e2e-003-real.spec.ts`, Microsoft Edge) | **7 / 7 PASS**: `browser-run.log`, screenshots in `browser/` |
| Web lint | Not run: `apps/web` has no ESLint config |

## 5. Security audit

All of these were tested through HTTP on the real stack:

- **Authentication:** 401 without a token.
- **Roles:** 403 for the wrong role. A tutor cannot read another tutor's student card, and a parent cannot read an unlinked child's card.
- **Not-found for others' classes:** another tutor's class answers 404, so its existence is not revealed.
- **Seat holders:** cannot cancel, rename or set links (403).
- **Self-booking:** a tutor cannot take a seat in their own class.
- **Registers:**
  - Outsiders, the tutor, and duplicate entries are refused (400).
  - The register is refused before the class starts.
  - Every record is stored with `recorded_by` = the tutor.
- **Parent consent:**
  - A parent's default link hides marks and attendance.
  - A parent cannot grant themself access (403).
  - Values appear only after the student grants access, and they match the student's own card.
- **Error responses:** no stack traces or SQL in any error body.
- **Headers:** Helmet headers present; `Cache-Control: private, no-store` on report cards.
- **Input limits:** register size capped at 500 entries; `forbidNonWhitelisted` rejects unknown fields; `?courseId=` accepts UUIDs only.

## 6. Performance, memory and resources

- **Latency:** p95 per endpoint under single load is 19–39 ms against a 500 ms budget. A 10-way burst on each endpoint all succeeded.
- **Sustained load:** 7,500 requests at 25 concurrent: 0 errors, DB connections steady at 6.
- **Further rounds:** 12,000 more requests. Working set rose from 141 to 370 MB and fell back after idle.
- **Heap-capped run** (`--max-old-space-size=160`): 18,000 requests, plateau about 270 MB, no out-of-memory, 0 errors.
- **Conclusion:** no unbounded leak and no connection leak. Details: `memory-resource-audit.txt`.
- **Concurrency safety:** the group seat race is serialised by an advisory lock. Eligibility is checked **before** taking the lock, so a slow check cannot starve the pool.

## 7. Regression results

**API DB suites on the throwaway DB** (`regression-jest-db-specs.txt`): 608 / 829 tests PASS when all suites share one DB. None of the failures come from E2E-003. Causes:

- **11 suites** each bootstrap "the first admin", so they fail when they share a database. Run one at a time on a fresh DB, 6 of them pass in full: class-notifications, course-management, parent-assignments, parent-classes, catalogue-listing, course-visibility. The remaining failures:
  - **classes-access** (1 test) and **course-discovery** (2 tests) expect the student routes to refuse tutors. Committed Learn Mode (33242e3) deliberately opened those routes to tutors. Current answers: 404 for a class that isn't the tutor's (no link leaked), and 201 for a tutor enrolling themself. **Product decision needed** on what these specs should expect.
  - **account-admin** (2 tests), **cli/admin-access** (3 tests) and **tutor-verification** (2 tests) belong to the **uncommitted ADMIN-USERS-002** work (admin role changes, mandatory reasons). Their DB specs had never been run before. One example: the self-decision test sends the reason "self", which is under the new 5-character minimum, so it gets 400 instead of 403. This is not a security hole; the spec is stale.
- **6 suites** (tutor-expertise, course-lifecycle, course-content, academic-integrity, tutor-assignments, course-ai) approve tutors straight from DRAFT in their set-up. The committed verification workflow (c9747b3) refuses that with 409. These are stale fixtures.

**Playwright, full suite** (`regression-playwright-full.log`): 657 PASS, 48 FAIL, 227 skipped.

- **4 failures were caused by this sprint**: tests asserting the old "attendance not recorded" text and behaviour. They were updated to the new behaviour and now pass. No assertion was loosened: the "no attendance rate" check became an exact check of the rate line.
- **The other 44 also fail with no API running** (`regression-playwright-failed-rerun-no-api.log`). They are in components this sprint did not change: admin tutors list, AI drafting wording, tutor account errors, lesson player, sidebar navigation, `html lang`, course builder, services, reviews, the students roster, and tutor-assignments. `home.spec.ts:29` and `dashboard.spec.ts:138` were already known failures. **This classification comes from reading the diff, not from a clean-baseline run.**

## 8. Remaining blockers and gaps

| # | Item | Owner decision needed? |
|---|---|---|
| G1 | The report card's subject table is always empty. `LearningAnalyticsRepository.build()` returns `subjectBreakdown: []` (committed EDU-PERF-005 code). | No: engineering work |
| G2 | The report card shows a blended "Overall % (grade)", which the tutor pages deliberately avoid ("no overall score"). | **Yes** |
| G3 | The tutor report card shows the student's name, while the tutor profile card says "Name: not shown to tutors". The attendance register also shows names, which tutors need to take attendance. | **Yes** |
| G4 | The student analytics **Attendance** page still says "Attendance is not recorded yet", although attendance is now recorded and shown on the report card. | No |
| G5 | Stale DB specs and Playwright specs listed in section 7 | Partly (Learn Mode expectations) |
| G6 | A student joining a group class gets no clash check against their other classes (pre-existing) | No |
| G7 | Duplicate `@Post()` handlers (`book`/`create`) in `StudentClassesController` (pre-existing) | No |
| G8 | Live DB: 0037, 0038 and the RBAC seed not applied | **Yes**: approval, plus a backup |
| G9 | Missing engineering standards documents (waived for this sprint only) | **Yes** |

## 9. Follow-up sprint: EDU-TUTOR-E2E-004

1. Implement `subjectBreakdown` in the analytics repository from course → subject, with real-DB tests (G1).
2. Apply the owner's decisions on G2 and G3 to the API, PDF and UI.
3. Show recorded attendance on the student analytics Attendance page (G4).
4. Update the stale DB specs: approve tutors through submit → approve; align the Learn Mode expectations once decided. Fix the ADMIN-USERS-002 specs, or the code if a spec exposes a real defect (G5).
5. Triage the 44 Playwright failures against a clean-HEAD baseline build (G5).
6. Add a clash check for group joins and remove the duplicate route (G6, G7).
7. With approval: back up the live DB, apply 0037, 0038 and `seed-rbac-roles.sql`, and verify with read-only checks (G8).

## 10. Git and deployment

- **Commits:** none. Every change is uncommitted in the working tree. Other uncommitted sprints (ADMIN-USERS-002, E2E-001/002) were left in place untouched.
- **Push / deploy:** none. Pushing to `main` deploys, so it needs the owner's explicit approval.
- **Migrations on live:** none applied.

## Evidence index

The repository ignores `*.log` files, so the `.log` files below stay on the machine that ran the tests and are not committed. `api-lifecycle-results.json` holds every lifecycle check with its outcome.

- `api-lifecycle-results.json`, `api-lifecycle-run.log`: lifecycle E2E, 198 checks
- `sample-report-card-student1.pdf`: a report card PDF rendered by the API
- `browser/01–11*.png`, `browser-run.log`: real-browser validation
- `memory-resource-audit.txt`: load, memory and connection audit
- `regression-jest-db-specs.txt`, `regression-playwright-full.log`, `regression-playwright-failed-rerun-no-api.log`: regression runs
- `0038_attendance_records.ROLLBACK.sql`: rollback for the new migration
