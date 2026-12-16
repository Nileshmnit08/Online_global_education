# EDU-PERF-004 — Tutor API Audit (Phase 1, baseline)

Evidence: `docs/evidence/EDU-PERF-004/endpoints-tutor-baseline-local.json`, `sql-tutor-baseline-local.json`, `workflows-baseline-local.json`. Measured on a throwaway local PostgreSQL with the seeded dataset (40 published courses, 300 enrolments, 48 assignments, 30 students). **Statement counts are exact (PostgreSQL log); millisecond latencies are local and only useful relatively.** Each count includes about one statement for the auth guard.

## 1. Read endpoints (38 distinct tutor GETs; heaviest first)

| Endpoint | Statements | Used by | Observation |
|---|---:|---|---|
| `/analytics/tutors/me/students/:id` | 50 | student detail | per-course / per-student loops |
| `/assignments` (tutor list) | 34 | 9 pages + fan-out | **loops `isTutorAssignedToCourse()` per distinct course** (`assignments.service.ts` `listTutorAssignments`); each call repeats `tutor_profiles → tutor_subject_expertise → group_subjects → group_instructors` (≈ 4 statements × course count) |
| `/courses/:id/content` | 28–33 | course page, curriculum | modules/lessons/resources fetched per level |
| `/analytics/tutors/me/students` | 21 | progress, students | |
| `/courses/:id/versions` | 17 | course page | |
| `/analytics/tutors/me/courses/:id` | 17 | course learners | |
| `/tutors/me/courses` | 13 | courses, profile, messages | already reduced in PERF-001/EDU-COURSE-BUG-007; still 13 |
| `/courses/:id` | 13 | assignment detail, course | |
| `/tutors/me/classes/summary` | 12 | classes, live classes (polled 60 s) | |
| `/tutors/me/students` | 12 | students | |
| `/tutors/me/profile` | 10 | profile, expertise page | **interactive transaction**: BEGIN, 6 child reads, COMMIT |
| `/tutors/me/assignments/overview` | 10 | assignments | |
| `/tutors/me/classes/options` | 10 | create class | |
| `/tutors/me/assignments/options` | 9 | wizard | |
| `/assignments/:id/submissions` | 7 | fan-out ×≤30 | |
| `/tutors/me/availability` | 7 | calendar, availability | |
| `/tutors/me/courses/options` | 6 | course builder | |
| `/users/me/profile` | 5 | every page (shell) | |
| `/tutors/me/expertise` | 3 | expertise | OK |
| `/academic/subjects`, `/pathways`, `/levels`, `/countries` | 3 each | expertise, builders | public catalogue, fetched per page, no HTTP caching |
| `/students/me/notifications/unread-count` | 2 | every page (shell bell) | OK |

## 2. Write / workflow endpoints (new this sprint)

Measured on local DB, single call each:

| Operation | Endpoint | Statements | Notes |
|---|---|---:|---|
| Expertise catalogue | `GET /academic/subjects?limit=100` | 3 | public data |
| Expertise options | `GET /tutors/me/expertise/options?subjectId=` | 7 | one call per selected subject card |
| **Add expertise (1 subject)** | `POST /tutors/me/expertise` | **12** | called once per subject, sequentially, by the UI |
| Edit expertise | `PATCH /tutors/me/expertise/:id` | 4 | |
| Remove expertise | `DELETE /tutors/me/expertise/:id` | 4 | |
| Course options | `GET /tutors/me/courses/options` | 6 | |
| **Create course draft (2 modules × 2 lessons)** | `POST /tutors/me/courses` | **18** | |
| Review status | `GET /tutors/me/courses/:id/review-status` | 7 | |
| Course detail | `GET /courses/:id` | 13 | |
| Course content | `GET /courses/:id/content` | 33 | |
| Submit for approval | `POST /tutors/me/courses/:id/submit` | 11 | even the validation rejection ("Lesson has no content", HTTP 400, correct business rule) costs 11 |
| Assignment options | `GET /tutors/me/assignments/options` | 9 | |
| **Eligible students** | `GET …/eligible-students?courseId=` (± `search`) | **6–9** | unthrottled keystroke search in UI |
| **Create assignment (5 targets)** | `POST /assignments` | **10** | `replaceAssignmentTargets` = `deleteMany` + N separate `create` inside `Promise.all` |
| **Publish assignment** | `POST /assignments/:id/publish` | **9** | |
| Assignment detail | `GET /assignments/:id` | 8 | |
| Assignment submissions | `GET /assignments/:id/submissions` | 10 (this run) / 7 (baseline) | |

Individual evaluation (`POST /assignments/submissions/:id/evaluate`) was **not measured** in this baseline (needs a submitted attempt); it is covered in Phase 3. Submission and grading records remain per-student rows (not touched by this audit).

## 3. Cross-cutting findings

1. **Repeated access checks.** The "is this tutor assigned to this course" check is implemented as 4 dependent queries and re-run per row/per call (`tutorCourseIds`, `isTutorAssignedToCourse`, assertions). A single-query helper already exists for the course list (`tutorCourseIds`, PERF-002 `tutorTeachingStats`) and is not used by `listTutorAssignments`.
2. **No tutor-wide submission list.** Forces the frontend N+1.
3. **Interactive transactions** on `/tutors/me/profile` add BEGIN/COMMIT round trips (2 of 10 statements).
4. **Throttle.** Default 60 req/min (`THROTTLE_LIMIT`), in-memory per instance; identity `refresh` 20/min, `login`/`register` 10/min (`identity.controller.ts`). Production value of `THROTTLE_LIMIT` NOT VERIFIED.
5. **Public catalogue endpoints** (`/academic/*`, `/courses/catalogue`, `/discovery/tutors/filters`) are `@Public()`, identical for everyone, and are fetched on every page open without HTTP cache headers. Safe to cache for a short period at the CDN and in the browser; tutor-specific data (expertise, approval status) must never share that cache.
6. **Client timeout.** `REQUEST_TIMEOUT_MS = 15 000` (`apps/web/src/lib/api.ts`). With the production model (0.4 s + 0.75 s/statement), any single request over about 19 sequential statements times out: `/courses/:id/content` (28–33), `/assignments` (34), `/analytics/tutors/me/students/:id` (50). This is why "server timeout" is reported on those pages; raising the timeout would only hide it and is not done.
7. **Correlation IDs.** Responses carry `meta.requestId: null` in the local run (observed in `workflows-baseline-local.json` error bodies), so request-level tracing across web → API → DB is not available today.
8. **Contracts.** No contract changes yet. Any new endpoint (tutor-wide submissions, batch expertise) will be additive.

## 4. Auth / authorisation observations (security baseline, to be re-verified in Phase 3)

- Tutor endpoints resolve the tutor from the JWT, not from a client-supplied id. Course ownership is enforced by the `tutor_subject_expertise` / `group_instructors` chain (the 4-query sequence above). The optimisation work must keep exactly this semantics.
- Cache keys on the frontend include `user.id`.
