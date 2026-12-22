# EDU-PAR-004: Parent Account Activation & Live Data Integration: Status Report

**Status: NOT COMPLETE. Production test data inserted and verified. Signed-in production browser tests PENDING**
(credentials not yet set on this machine). Owner decision on 0037: **option 2, 0037 stays off production for now.**
The latest round is in **§16**, and the separate 0037 impact assessment is in `0037-IMPACT-ASSESSMENT.md`.

- The code is committed and pushed (`a96d22d`), and that deploy is verified (§16).
- The first insert attempt (v1, §0) stopped itself and wrote nothing.
- The schema-compatible v2 insert was run on production at 14:45 IST, and every validation check passes (§16).

Date: 2026-12-21. Baseline: `6d4f0cf`.

---

## 0. Blocker (resolved for EDU-PAR-004 by owner option 2, see §16): live schema changed during this sprint (migration 0037 is no longer applied on live)

| When (2026-12-21) | Live `public.live_classes` / `live_class_events` | Source |
|---|---|---|
| Stage-1 audit and schema read (`live/q8-out.txt`) | 0037 present: `booking_type`, `delivery_format`, `max_capacity`, `tutor_service_id`, `venue_*`, 3 checks; event check with 8 values | read-only queries |
| Production insert attempt (≈13:55 IST) | `ERROR: column "booking_type" of relation "live_classes" does not exist`; the single transaction rolled back | `live.js execute` |
| Immediately after (`live/live-schema-0037-state-now.txt`) | All 0037 columns, checks and `idx_live_classes_group_discovery` gone; `tutor_services.venue_*` gone; event check back to the **0033** five values. `attendance_records` (0038) still present | read-only queries, via both `pg` and the API's Prisma client |

- **This session did not cause it.** Every live connection in this sprint was read-only, except the one insert, and that
  failed and rolled back. The corrected rollback script was run only against a scratch database on 127.0.0.1:55438.
  That test also re-applied 0037, so had it reached live, the columns would be back. No other Claude session was running
  on this machine. The repository has a rollback file at
  `docs/evidence/EDU-TUTOR-E2E-002/0037_group_and_offline_class_bookings.ROLLBACK.sql`, but nothing here runs it
  automatically. **Who or what rolled back 0037 on live is unknown and needs the owner's attention.**
- **Likely production impact (inferred, not tested):** the deployed API's Prisma model of `LiveClass` includes these
  columns, and Prisma selects every scalar column by default. Class pages for tutors, students, parents and admins, and
  anything that reads `live_classes` through Prisma, will probably fail with "column does not exist" until 0037 is
  applied again or the code is rolled back to match.
- **Per §14 the operation was stopped and is reported here.** Re-applying 0037 is outside this sprint's authorisation
  ("Do not reapply or roll back 0037/0038").
- **To finish:** once the owner restores the schema (re-applies 0037) or decides otherwise, run the same insert again.
  It is unchanged and idempotence-guarded, and it re-checks every precondition. If the owner decides 0037 stays off, the
  generator must drop the four 0037 columns from the class rows first (they only carry the 0037 defaults).

Pre-write live counts and the post-attempt counts are identical (`live/live-counts-before.txt`,
`live/live-counts-after.txt`). The validation run after the attempt shows no link and no test rows
(`live/live-validate-after.txt`).

---

## 1. Account verification (live, read-only)

| Account | Live state | Use |
|---|---|---|
| `visit1991@gmail.com` | ACTIVE, role PARENT (ACTIVE), parent profile present, **email not verified**, no links | the parent |
| `testnilesh@gmail.com` | **does not exist** | replaced, as the owner decided |
| `testnilesh123@gmail.com` | ACTIVE, role STUDENT only, student profile, no records of any kind | the linked student (substitution recorded) |
| `test123@gmail.com` | ACTIVE TUTOR, tutor profile `7ad4f86a…` | tutor, evaluator and author of the test records |

- No account was created, renamed or changed on live. No password or role was touched.
- **Email verification:** sign-in does **not** require a verified email. `IdentityService.login` checks only
  `account_status = 'ACTIVE'`; password recovery needs a verified email. The parent can sign in now.
- Verification stays with the normal process. Note that email delivery is mock-only, so a verification email cannot
  arrive until a real provider is configured. Nothing was bypassed.

## 2. Parent–child link (on production since the v2 insert, §16)

The script writes the verified end state the normal flow produces (invite → accept → `verifyRelationship`):

- **Relationship:** `student_guardian_relationships` ACTIVE, type PARENT, primary, `requested_by` = parent, `verified_at`/`activated_at` = now.
- **Consent:** `guardian_consents` PARENTAL_LINKING v1.0, GLOBAL. The evidence reference states honestly that it is an owner-approved test link.
- **Permissions:** VIEW_PROFILE, VIEW_ENROLMENT, VIEW_PROGRESS, RECEIVE_NOTIFICATIONS (the defaults) plus VIEW_ATTENDANCE, VIEW_ASSIGNMENTS, VIEW_RESULTS. **No VIEW_FEES.**
- **Guards** abort the whole transaction if:
  - the parent or student is missing, inactive or has the wrong role;
  - the student holds another role;
  - any link between the pair already exists;
  - any test course or notification exists.

Rehearsed locally:

- exactly one relationship, ACTIVE;
- 7 permissions;
- the student keeps STUDENT only;
- a second run is refused by the guard.

## 3. Record inventory

Every record has a fixed UUID (SHA-1 of a name), so the inventory and the cleanup name exactly the inserted rows.

- `sql/par004-insert.sql`: one transaction, guards first.
- `sql/par004-validate.sql`: read only.
- `sql/par004-cleanup.sql`: FK order; also removes the notifications the app derives from test records.
- `sql/par004-inventory.csv`: table, id, record type, student, created_at (run time), cleanup SQL per row.

| Table | Rows | What |
|---|---|---|
| student_guardian_relationships / guardian_consents / guardian_access_permissions | 1 / 1 / 7 | the link |
| courses | 5 | `[TEST] Mathematics`, Physics, Chemistry, Biology, English. **DRAFT** (not public), real live subject IDs |
| student_course_enrolments / student_course_progress | 5 / 5 | ACTIVE (ADMIN source); 14, 12, 13, 15, 16 of 20 lessons |
| assignments / assignment_targets | 7 / 7 | one graded worksheet per subject, two pending (due Jan 2027), targeted to the student only |
| assignment_submissions / assignment_evaluations | 5 / 5 | PUBLISHED evaluations with the five approved feedback texts, verbatim |
| examinations / examination_attempts / examination_results | 11 / 11 / 11 | October and November unit test per subject (published), plus one **unpublished** December result that must stay hidden. No exam targets, so they appear in no one's exam list |
| live_classes / live_class_participants / live_class_events | 46 / 92 / 89 | 22 October + 21 November weekday classes (COMPLETED), 3 SCHEDULED in January 2027 |
| attendance_records | 43 | October: 18 present, 2 late, 1 excused, 1 absent. November: 17 present, 1 late, 2 excused, 1 absent |
| announcements | 1 | PUBLISHED, target **COURSE** (the test Mathematics course), so only the test student is eligible. Never ALL_USERS |
| notifications | 5 | the parent's four `[TEST]` notifications (one read) plus the announcement's parent row (`ann:<id>:<parent>`, the key inbox sync would use) |
| **Total** | **357** | every title, description or feedback carries `[TEST]` (validation `should_be_zero = 0`) |

**Cleanup rehearsal (local):**

- Removed all 357 rows plus 7 student-inbox notifications the app derived from them.
- Kept the users and the parent access audit log.
- A second rehearsal added unrelated "real" rows (course, enrolment, class, a parent note and a student note). All survived the cleanup.

## 4. Academic report (as the dashboard shows it, local)

| Subject | Completion | Assignment | Oct → Nov exam | Status | Tutor feedback (verbatim) |
|---|---|---|---|---|---|
| Mathematics | 70% | 39/50 | 68 → 74 (B) ▲6 | Good | [TEST] Good understanding of basic concepts. Needs additional practice with advanced problem-solving. |
| Physics | 60% | 34/50 | 61 → 66 (C) ▲5 | Good | [TEST] Shows improvement in numerical problem-solving. More revision of fundamental concepts is recommended. |
| Chemistry | 65% | 36/50 | 64 → 70 (B) ▲6 | Good | [TEST] Good progress in theoretical concepts. Improve consistency in practical and numerical exercises. |
| Biology | 75% | 41/50 | 75 → 79 (B) ▲4 | Good | [TEST] Demonstrates good understanding of biological concepts. Regular revision is recommended. |
| English | 80% | 42/50 | 78 → 81 (A) ▲3 | Strong | [TEST] Good reading comprehension. Continue working on grammar and written expression. |

- Grades use the report card scale (A+ ≥90, A ≥80, B ≥70, C ≥60, D ≥50).
- "To work on" is the feedback's advice sentence(s). It is never invented.
- A TEST DATA banner, a TEST tag on every test record, and a results notice ("not officially released institutional
  results") keep the demonstration data from passing as official.

## 5. Attendance: October and November 2026

| Month | Present | Late | Excused (leave) | Absent | Marked | Rate | Teaching days |
|---|---|---|---|---|---|---|---|
| October | 18 | 2 | 1 | 1 | 22 | 90.91% | 22 |
| November | 17 | 1 | 2 | 1 | 21 | 85.71% (▼5.2) | 21 |

- Leave is shown as EXCUSED, using the existing statuses; no LEAVE value was added.
- Weekends are not teaching days. Published HOLIDAY calendar events are excluded too: a class marked on a holiday is
  listed but never counted, and an unmarked day is never an absence.
- **Limitation:** live has no published holiday events for October or November 2026, so only weekends are excluded.
  Holiday handling is proven by unit and mocked tests.

## 6. Learning information

Enrolled subjects (5), completed and pending lessons (from course progress), assignments (5 graded, 2 pending), submissions, tutor comments, and upcoming classes (3 in January). All of these come from the existing structures and the existing parent pages and endpoints.

## 7. Notifications and announcements

- `[TEST] Academic Progress Update`, `[TEST] Attendance Update`, `[TEST] Assignment Reminder` and `[TEST] Examination Update` carry the approved texts and dates, with one read and three unread.
- `[TEST] Parent Announcement: Term Progress Reviews` appears in the dashboard's Announcements section (INSTITUTION category).
- Read/unread persists across refresh, sign-out and sign-in, and a second device.
- An unrelated parent sees none of it, and the student does not get the parent-only notifications.

## 8. API (new, read only, `ParentsModule`)

| Endpoint | Rule |
|---|---|
| `GET /api/v1/parents/me/children/:studentId/attendance/monthly?month=YYYY-MM&timezone=` | PARENT role, ACTIVE link to this student, VIEW_ATTENDANCE. Per-day status, counts, rate, teaching days, holidays, previous month, change. No tutor notes |
| `GET /api/v1/parents/me/children/:studentId/academic-record` | PARENT role, ACTIVE link. Results need VIEW_RESULTS: published only, result status PUBLISHED, exam not DRAFT/CANCELLED. Feedback needs VIEW_ASSIGNMENTS: PUBLISHED evaluations only, never `private_notes`. Each unshared section is `null` with its reason |

- The student ID only selects among the caller's own ACTIVE links; any other ID is 403 before anything is read. Access is logged (`parent_dashboard_access_logs`: ATTENDANCE, RESULTS, FEEDBACK).
- `/attendance` itself was already taken by the EDU-021 monitoring stub, hence `/attendance/monthly`.

## 9. Security tests

The local API checks (`local-api-checks.json`) passed 45/45. They cover:

- sign-in for the unverified parent, the student, and an unrelated parent;
- the link and the dashboard;
- both months exactly, the empty December, and an invalid month (400);
- the unpublished result hidden;
- feedback verbatim, with no private notes;
- the report card (5 subjects, 43 sessions), assignments (7) and classes (3 upcoming);
- notifications and read/unread persistence;
- 403 for the unrelated parent on attendance, results and the report card;
- 403 for the parent asking about an unlinked student;
- 403 for the student on the parent endpoints;
- 403 for the parent marking or correcting attendance;
- 401 without a token;
- the announcement reaching only the enrolled student.

**Observation (existing, not changed):** EDU-020's `ParentsController` has no role guard, because students accept and verify links through it. A student calling `/parents/me/dashboard` gets an empty guardian view of their own, never anyone else's data.

## 10. Screenshots (`local-e2e/`, local stack, real API)

| Scenario | Screenshot |
|---|---|
| Student blocked from the parent portal | 01 |
| Child link | 03 |
| Full dashboard | 04 |
| Subject progress | 05 |
| Exam results | 06 |
| Tutor feedback | 07 |
| Live classes | 08 |
| Assignments | 09 |
| October | 10 |
| November | 11 |
| Notifications | 12 |
| Announcements | 13 |
| Marked read | 14 |
| Mobile dashboard (390 px) | 17 |
| Unrelated parent | 19 |

## 11. End-to-end (browser) results

`apps/web/e2e/parent-live-data.spec.ts` (credentials only from environment variables) passed **17/17 tests covering all 20 scenarios** on the local stack:

1. student sign-in;
2. parent sign-in;
3. link;
4. dashboard;
5. progress;
6. exams;
7. feedback;
8. learning;
9. assignments;
10. October;
11. November;
12. notifications;
13. announcements;
14. read/unread;
15. refresh;
16. sign-out and sign-in;
17. a second device;
18. parent authorisation;
19. the unrelated parent sees nothing;
20. the page matches the API and database.

**Production E2E: pending.** The data is not on live (§0), the new endpoints are not deployed, and no production credentials were provided. When all three are in place, run the same spec against production with env credentials.

## 12. Tests and build

| Check | Result |
|---|---|
| API `tsc` | pass |
| New API unit tests (`parent-academic-record.service.spec.ts`) | 11/11 |
| API jest, full | 105 suites passed, 33 skipped, 0 failed (§12a) |
| Web `tsc` | pass |
| vitest | 583 passed (577 before + 6 new) |
| Parent dashboard Playwright (mocked) | 47 passed (37 before + 10 new), 1 skipped |
| Web build | pass |
| Full Playwright regression | no new failures against the FIX-01 baseline (§12a) |
| Corrected 0037 rollback (documentation only) | tested on a scratch local DB: removes the 0037 columns, restores the exact 0033 check, and 0037 re-applies cleanly afterwards. **Never run on live** |

### 12a. Full regression results

- **API jest, full suite, run alone:** 105 suites passed, 33 skipped, 0 failed (473 tests passed, 397 skipped). The skipped suites need `TEST_DATABASE_URL`. An earlier run that went at the same time as Playwright had 3 suites time out in `beforeAll`. That was load, not code: the same suites pass when run alone.
- **Playwright, like-for-like subset** (the FIX-01 baseline files `parent-dashboard`, `mocked`, `i18n`, `admin-accounts`, `register`, `tutor-evaluation`): 17 failed, 374 passed, 5 skipped. These are the same 17 failures recorded at the FIX-01 baseline:
  - `mocked.spec.ts`: sidebar entries ×4, session expiry, responsive tutor 360 and admin 768/1280, lesson player ×2, tutor portal ×4, tutor courses ×2;
  - `tutor-evaluation.spec.ts`: sidebar highlight.

  There are **no new failures**.
- **Playwright, other files:** 11 failures in tutor specs that had no FIX-01 baseline: `tutor-account` (3), `tutor-assignments` (2), `tutor-course-builder`, `tutor-reviews`, `tutor-services` and `tutor-students` (3). This sprint changed no tutor page, component or API. Its only shared web change is adding `export` to `CATEGORY` in `report-card.tsx`, which has no runtime effect. So these failures are probably pre-existing, but no baseline run proves it.
- **Evidence PNGs:** all 88 tracked PNGs were backed up before the Playwright runs, then restored and checked against their SHA-256 hashes (88/88 match). The Playwright specs now write screenshots to `test-results/`, not the docs folders. The `EDU-PAR-003*` evidence folders are untracked and were not overwritten.
- **Correction (found later the same day):** the backup's pattern `docs/frontend/screenshots/**/*.png` does not match files directly inside `screenshots/` (git needs a subfolder for `**/`).
  - The full regression run re-rendered 12 such tracked screenshots (`edu-web-038/039/040-*`) between 13:42 and 14:18.
  - All 12 were already modified and uncommitted before this sprint, according to a `git status` earlier in this conversation, so they are part of the standing "modified PNGs" exclusion.
  - Their committed versions are intact in git. Their earlier uncommitted versions were not backed up and are lost.

## 13. Git and deployment

- **Committed and pushed as `a96d22d`** (approved). Production deploy verified in §16. Still uncommitted: the small `parent-live-data.spec.ts` change from §16 (configurable base address, and test 21).
- Files in `a96d22d`. New files:
  - `services/api/src/modules/parents/academic-record/*` (service, controller, dto);
  - `services/api/src/modules/parents/tests/parent-academic-record.service.spec.ts`;
  - `apps/web/src/lib/parentAcademic.ts`;
  - `apps/web/src/components/parent/academic-record.tsx`;
  - `apps/web/tests/parent-academic.test.ts`;
  - `apps/web/e2e/parent-live-data.spec.ts`.
- Changed files:
  - `parents.module.ts`;
  - `app/parent/dashboard/page.tsx`;
  - `components/parent/dashboard.tsx` (attendance card note);
  - `components/analytics/report-card.tsx` (exports the status labels);
  - `e2e/parent-dashboard.spec.ts` (new tests; screenshots now go to `test-results` unless an evidence folder is named, so routine runs never overwrite past evidence).
- Excluded as agreed: the admin-users change, the deleted admin-web tutor files, the modified evidence PNGs, and `e2e/admin-queues.spec.ts`.
- No migration.

## 14. Cleanup instructions

1. Run `sql/par004-cleanup.sql` as one transaction, with the same `live.js execute` runner or any SQL client. It deletes only the inventoried IDs, plus notifications whose `source_record_id` is one of them.
2. Then run `sql/par004-validate.sql`. Every test count must be 0.
3. What stays: users and roles (none were created), and `parent_dashboard_access_logs` rows (an audit trail; delete them only by explicit decision).

## 15. Governance notes

- The sprint-gate standards documents are still missing. This sprint ran under the owner's waiver.
- Not assumed: any documented production-change procedure. SQL scripts were prepared as the owner prefers. The production DB was reached with the API's own `DATABASE_URL` from the local `.env`, never printed or logged.

---

## 16. Owner option 2 (0037 stays off production): execution, 21 December 2026

### 16a. Verification sequence (the owner's table)

| Step | Required | Result | Evidence |
|---|---|---|---|
| Production schema inspection | PASS | **PASS.** Production differs from the migrations only by the missing 0037, plus one pre-existing drift (`assignments.course_id` nullable). Rechecked right before the insert: unchanged. | `0037-IMPACT-ASSESSMENT.md` §3; `impact-0037/schema-diff-production-vs-migrations.txt` |
| Test-data compatibility | PASS | **PASS.** The v2 insert uses no 0037 column (0 references). It was rehearsed on a local copy whose schema matches production line for line (0 differences): insert OK, all validations OK, a second run refused by the guard. | `sql/par004-*.sql` (v2); v1 kept in `sql/superseded-v1/` |
| Test-data insertion | authorised and verified | **DONE.** Production at 14:45:49 IST: one transaction, 357 INSERTs, committed. | `live/v2-intended-operation.txt` (SHA-256 of the exact script), `live/v2-precheck.txt`, `live/v2-execute.txt` |
| Database relationship checks | PASS | **PASS** on production: see 16c | `live/v2-validate-after.txt`, `live/v2-idcheck-after.txt`, `live/v2-counts-*.txt` |
| Parent signed-in browser test | PASS | **PENDING.** The `PAR004_*` variables are not set on this machine. Predicted on the production-shaped local stack: tests 02–07 and 09–20 pass; 08 fails (0037). | 16d |
| Student signed-in browser test | PASS | **PENDING** (same reason). Predicted: 01 passes; 21 fails (0037). | 16d |
| Existing class-feature regression | PASS | **FAIL while 0037 is off.** 14 of 20 class endpoints return 500 on the production-shaped copy, and all 20 return 200 once 0037 is applied there. Not caused by EDU-PAR-004. | `0037-IMPACT-ASSESSMENT.md` §4 |

### 16b. What changed in the insert (v2)

- Only the 46 `live_classes` rows changed: they no longer set `booking_type`, `delivery_format` or `max_capacity`.
- Everything else is identical to v1: all IDs, the guard, the cleanup and the inventory (the cleanup and inventory files did not change at all).
- If 0037 is reapplied later, these rows take its defaults (PRIVATE / ONLINE / 1).

### 16c. Production result (read-only checks after the insert)

- **The link:** exactly one ACTIVE PARENT relationship between `visit1991@gmail.com` and `testnilesh123@gmail.com`, verified.
  - 7 permissions: VIEW_PROFILE, VIEW_ENROLMENT, VIEW_PROGRESS, RECEIVE_NOTIFICATIONS, VIEW_ATTENDANCE, VIEW_ASSIGNMENTS and VIEW_RESULTS. No VIEW_FEES.
  - The student keeps the STUDENT role only, and no other guardian is linked.
- **Attendance:** October 18 present / 2 late / 1 excused / 1 absent; November 17 / 1 / 2 / 1.
- **Results and feedback:** 10 published results, 1 unpublished, 5 published evaluations.
- **Notifications:** the parent has 5, 4 of them unread.
- **No untitled rows:** every course, class, exam and assignment title starts with `[TEST]`.
- **Counts:** all 357 IDs are present. Each table grew by exactly its inventory count (e.g. courses 32→37, notifications 40→45, live_classes 0→46).
- **Real data untouched:** users stayed at 19, and no existing row was updated or deleted. The insert contains only INSERTs, behind a guard.
- **Foreign keys and uniqueness:** enforced by the database inside the one transaction (any violation would have rolled it all back). The guard refuses a second run.

### 16d. Rehearsal on the production-shaped local stack

**Cleanup (rollback) test:**
- Sentinel "real" rows were added for the same parent, student and tutor: a course, a class, a class participant, and one notification each for the parent and the student.
- `par004-cleanup.sql` removed all 357 test rows: every ID count was 0 afterwards.
- All sentinels and all three accounts were kept.

**Browser spec** (`parent-live-data.spec.ts`, local passwords only):
- 16 of 18 pass. 08 and 21 fail on missing 0037 columns.
- With 0037 applied to the same local database, 08 and 21 pass (control run).
- The earlier failure of test 19 was the session-refresh rate limit from three back-to-back runs ("We could not check your session"). It passed after the API restart.

**Production deploy of `a96d22d`:**
- `GET /api/v1/health` returns 200 with the database connected.
- The two new routes answer **401** without a token, while an unknown route under the same path answers 404. So the new routes are deployed.

### 16e. Spec change (uncommitted)

- `PAR004_BASE_URL` sets the address under test (default `http://localhost:3001`).
- New test **21** checks the student's existing class endpoints and page (the 0037 regression check). On production it is expected to fail until 0037 is resolved.

### 16f. To finish

1. Set on this machine (never in chat or files): `PAR004_PARENT_EMAIL`, `PAR004_PARENT_PASSWORD`, `PAR004_STUDENT_EMAIL`, `PAR004_STUDENT_PASSWORD`.
   - Optionally also `PAR004_OTHER_PARENT_EMAIL` / `PAR004_OTHER_PARENT_PASSWORD` for an existing unrelated parent, for test 19.
2. Run with `PAR004_E2E=1` and `PAR004_BASE_URL=https://online-global-education-web.vercel.app`:
   `npx playwright test e2e/parent-live-data.spec.ts --workers=1` in `apps/web`.
   - Test 14–17 changes one notification's read flag and puts it back.
3. Decide on 0037 using `0037-IMPACT-ASSESSMENT.md`. Tests 08 and 21 can pass only after that.
