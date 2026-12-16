# EDU-PERF-002 — Admin tutor oversight (`GET /admin/oversight/tutors`)

## Result (simulated remote DB, ≈ 80 ms RTT, `connection_limit=1`)

| | Cold | Warm p50 | Warm p95 | Queries | Target |
|---|---:|---:|---:|---:|---|
| Baseline | 2 963 ms | 1 822 ms | 1 925 ms | 18 | < 1 s |
| After (back-to-back, N=10) | 1 181 ms | 604 ms | 706 ms | 6 | |
| After (spaced 3 s, N=20) | 1 098 ms | 606 ms | 790 ms | 6–7 | |

**Warm: PASS (< 1 s), 3.0× faster p50.** **Cold: not met** — the first call after an idle gap is 1.1–1.25 s. I did not isolate why (the warm path is 6 sequential statements ≈ 0.6 s; the extra ≈ 0.5 s on the first call is consistent with per-statement preparation round trips on a cold connection, but this was not verified). Local, un-delayed: 54 → 31 ms p50.

Evidence: `endpoints-baseline-sim.json`, `endpoints-final-sim.json`, `endpoints-final-sim-spaced.json`, `sql-*.json`.

## Root cause

The list returned one page of tutors, but for **each tutor on the page** the service called `tutorCourseIds()` (3 queries: expertise, group instructors, group subjects, plus the profile read) and then counted distinct students with a further query. At ~5 queries per tutor that is ≈ 50 serialised round trips for a page of 10 on a `connection_limit=1` connection (18 statements in total for the seed's page). Pagination was already server-side; the cost was the per-row loop (N+1).

## Fix

* `services/api/src/modules/learning-content/tutor-course-access.ts` — new `tutorTeachingStats(prisma, userIds, enrolledStatuses)`: **one** raw SQL for the whole page, returning per-tutor `courses` and distinct `students`. It unions the same three sources as `tutorCourseIds` (expertise naming the course; an `ACTIVE`, in-date instructor assignment to a non-archived group; an `ACTIVE` group-subject entry on a non-archived group), requires a tutor profile exactly like the original, and counts students whose enrolment status is in `ENROLLED_STATUSES`.
* `services/api/src/modules/academic-oversight/academic-oversight.service.ts` — `tutors()` runs the paged `findMany`, the `count`, and then the single stats query. The original `tutorCourseIds` is unchanged and still used for course editing/visibility rules.
* No `select *`: the page query already uses an explicit `select`; no caching was added (admin data is private and changes; not worth the staleness risk).

What did not change: the admin permission checks (controller guards), the response shape, the displayed columns, paging parameters, filters (`accountStatus`, `verificationStatus`, `search`).

## Why not `Promise.all` for more

The `findMany` and `count` were already parallel, but on `connection_limit=1` parallel queries simply queue; the saving came from removing queries, not from overlapping them. The stats query depends on the page's user ids, so it follows the page read.

## Tests

* `academic-oversight.db.spec.ts` (real DB): the tutors list shows courses = `tutorCourseIds().length`, distinct students counted once across a dropped and an active enrolment, a student never appears as a tutor, and `limit/page` is applied server-side.
* `tutor-access.db.spec.ts` (real DB): `tutorTeachingStats` equals `tutorCourseIds` for a tutor with all three kinds of link, an ended assignment, an archived group, a plain group instructor and an unknown id; empty input returns an empty map.
* Existing oversight rule/permission specs unchanged and passing (see regression results).

## Remaining

`GET /admin/oversight/summary` is still 16 queries / ≈ 1.6 s in the simulation and was not in this sprint's scope; it is the next oversight candidate.
