# EDU-WEB-005 — Student Examinations, Tests & Results Management

**Status: NOT COMPLETE.** The student frontend is built and verified against the real API on a throwaway PostgreSQL. The sprint cannot be accepted because of backend defects (B1 is a blocker on the live schema) and missing backend endpoints. Nothing was committed, no migration was applied, no live data was touched.

## 1. Prerequisites

| Item | Result |
|---|---|
| EDU-WEB-001–003 (shell, auth, dashboard, courses) | Present; regression suites pass |
| EDU-WEB-004 (assignments) | Present, itself "NOT COMPLETE" (see its report) |
| Exam / attempt / result APIs | Present in `services/api/src/modules/assessments/` |
| Attempt creation on the current schema | **Fails (B1)** |

Prisma models, DTOs and controllers were inspected before building. No parallel assessment system was created.

## 2. What was built (`apps/web`)

- `/student/examinations` — cards with course, subject, opens/closes, duration, max/passing marks, availability badge. Filters: All, Upcoming, Available Now, Closed (with counts).
- `/[examId]` details; `/[examId]/instructions` (rules, acknowledgement checkbox, **Start Examination**); `/[examId]/attempt?attempt=<id>`; `/results`; `/results/[attemptId]`.
- Player: server-clock countdown (`role="timer"`), progress, question navigator (always visible on desktop, collapsible on tablet/mobile), mark for review, review/summary panel (answered / not answered / marked), confirm-before-submit warning, duplicate-submit lock, per-question auto-save with retry/backoff, flush on reconnect, unload guard, refresh recovery. Focus mode removes the sidebar and header during an attempt.
- Question types rendered: MCQ_SINGLE, MCQ_MULTIPLE, TRUE_FALSE, SHORT_ANSWER, LONG_ANSWER, NUMERICAL, FILL_BLANK, MATCH_FOLLOWING, ORDERING. IMAGE_BASED, AUDIO_BASED, CASE_STUDY, MATH_EQUATION show an "unsupported" note (the model defines no answer shape or authorised media for them).
- Timing: the browser never submits on its own. At zero it only polls the server; the backend auto-submits expired attempts. The clock offset comes from the response `Date` header (conservative: the countdown never shows more time than remains).
- Results: shown only when the API returns them (403 "not published" → "Results pending"). Pass/fail is the platform's own value, never an assumed threshold. No answer keys are rendered.
- Performance: aggregate figures from `GET /analytics/students/me/examinations` only.

## 3. API mapping

| Purpose | Method / route | Request | Response (used) | Auth / authorization | Errors handled |
|---|---|---|---|---|---|
| List | GET `/students/me/examinations` | — | exam list incl. `examinationPolicy`, schedule, marks | student JWT; only targeted exams | 401, 403, 5xx |
| Instructions | GET `/examinations/:examId/instructions` | — | title, instructions, duration, window | student; targeted only | 403, 404 |
| Start | POST `/examinations/:examId/start` | — | attempt (creates or resumes IN_PROGRESS), deadline | student; window + attempt limit | 400 (window/limit), 403, 500 (B1) |
| Get attempt | GET `/examination-attempts/:attemptId` | — | attempt, question snapshots, saved answers; auto-submits if expired | owner only | 403, 404 |
| Save answer | PUT `/examination-attempts/:attemptId/answers/:questionId` | `{answerData: object, markedForReview?}` | saved answer | owner only | 409 (closed), 403, 429/5xx retried |
| Submit | POST `/examination-attempts/:attemptId/submit` | — | submitted attempt | owner only | 409 (already submitted), 403 |
| Result | GET `/examination-attempts/:attemptId/result` | — | marks, percentage, pass flag, per-question marks | owner only; published only | 403 (not published / not yours) |
| Analytics | GET `/analytics/students/me/examinations` | — | attemptedCount, average/highest/lowest %, passPercentage | student | 401, 5xx |

Answer shapes written by the UI (matching what the evaluator reads): `selectedOptionSequence`, `selectedOptionSequences[]`, `selectedAnswer` (boolean), `numericValue`, `textAnswer`, `pairs[{left,right}]`, `orderedItems[]`. Emptied answers are saved as `{}` because the backend counts `[]`/`''` as answered (negative-marking risk).

## 4. Backend gap report (confirmed on a throwaway PostgreSQL built from the repo migrations)

Probe `verify-exams.js`: 61 passed, 7 failed after removing the FKs in the throwaway DB (plus the as-is start failure).

| # | Severity | Finding |
|---|---|---|
| B1 | **Blocker** | `examination_attempts.student_id` and `examination_results.student_id` reference `students(id)`, but the API writes the user ID. `POST /examinations/:id/start` returns 500 for every student. The FK was also confirmed on the live Supabase schema by a read-only catalog query. The seeded tests only run because the two FKs were dropped in the throwaway DB. |
| B2 | High | Answer-key exposure: `questionSnapshot.options[].optionData` is returned unfiltered (e.g. `{"isCorrect":true}`); depends on how authors store options. MATCH_FOLLOWING `leftItems`/`rightItems` share index order with `pairs`, so pairing is recoverable from the raw API (UI sorts right items as a mitigation only). |
| B3 | High | After submit, while the result is PENDING, `GET attempt` returns per-question `isCorrect`/`awardedMarks`. A published result returns the full attempt including keys and explanations. Objective-only exams auto-publish on submit, so correct answers are visible to one student while others may still be sitting. |
| B4 | Medium | `GET /students/me/examinations` returns the full `examinationPolicy` (question ids, marks, negative marks) and the `targets` array (other students' user IDs for multi-target exams). |
| B5 | Medium | Answer payload is not validated per question type (any JSON object stored). |
| B6 | Medium | Start snapshots current question content, not the stored `questionVersion`. |
| B7 | Info | No acknowledgement step exists in the backend; the checkbox is client-only and starting is what creates the attempt. |

Missing endpoints (not invented; the UI shows an honest "unavailable" notice): list of a student's attempts/results (attempt IDs are known only from the start/submit response); per-exam attempt status, attempts remaining and eligibility; exam type; tutor comments; subject-wise results; score history/trend. Consequently **not built**: attempt history list, In Progress / Completed / Results Released filters, exam type, tutor comments, subject-wise breakdown, trends / strong-weak areas.

## 5. Security results (real API, throwaway DB)

Passed: non-targeted student refused on list/instructions/start (403); student cannot read exam definitions or questions; start refused outside the window (400); resume returns the same attempt and deadline; deadline set by the server and capped at window end; cross-student GET/PUT/submit/result refused (403) and tutor/parent cannot read attempts; student cannot evaluate or publish; concurrent double submit gives one 201 and one 409; save or submit after submit gives 409; result 403 until published; attempt limit enforced; expiry enforced server-side (save after deadline 409, GET auto-submits, no restart after window). Browser test confirms no key-like fields in responses before submit for the seeded content. No service-role keys or DB credentials in the bundle (secrets scan: 0 files for DATABASE_URL and both JWT secrets). Failing items are B2–B5 above.

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit tests (vitest) | 95/95 |
| Production build | Compiled successfully; new routes listed |
| Mocked browser suite (`mocked.spec.ts`, incl. 30 exam tests; 360/768/1280px overflow checks) | 106/106 |
| Seeded real-API exam spec (`exam-seeded.spec.ts`) | 4/4 in one clean run on a fresh DB (**requires the two FKs dropped in the throwaway DB**) |
| Seeded student spec (`student-seeded.spec.ts`) | 7/7 |
| Real-API regression (`real-api.spec.ts`) | 7/7 |

Notes: the refresh endpoint is rate limited; frequent reloads produced one HTTP 429 ("could not check your session") during testing, so suites were separated by API restarts or waits. This is a product note, not an app defect. Real student attempts were never touched; no accounts were created on live Supabase. Throwaway servers started for testing were stopped; ports 3000/3001/55436 are free.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-005-{list,details,instructions,player,player-answered,review,submitted,result,result-pending,results}-{desktop,mobile}.png`

## 8. Definition of done

- [x] Exam list, details, instructions, player, saving, submission, results, performance summary built
- [x] Server-authoritative timing; no client auto-submit
- [x] No answer keys rendered; no assumed pass threshold; nothing invented
- [x] Responsive; tests, type check and build pass
- [ ] Starting an exam on the current schema (B1)
- [ ] Answer-key protection guaranteed by the backend (B2, B3)
- [ ] Attempt history, status filters, subject-wise results, tutor comments (missing endpoints)

## 9. Recommendation

Run a separate backend sprint (with an approved migration): fix the FKs to reference users (or write the student ID), strip `optionData`/keys and per-question correctness from attempt responses until release, narrow the list payload, validate answers per type, and add attempt-list, eligibility/attempt-status and tutor-comment endpoints. Then re-run the seeded suite without the FK workaround and finish the missing screens. Next sprint after that: EDU-WEB-006.
