# EDU-PERF-006 — Audit: Tutor Dashboard and Student List Payloads

Baseline: `main` at `c223814` (EDU-PERF-005 stage 2). Nothing in this sprint is committed, pushed or deployed.
All numbers come from a throw-away local PostgreSQL (embedded, port 54329) with synthetic data, a local API and a local
`next start`, Edge, hard loads with an empty cache. They contain **no network latency** and are **not production figures**.
Anything about production is labelled *modeled*.

Raw evidence: `docs/evidence/EDU-PERF-006/` (`baseline/`, `after/`, `equivalence/`, `e2e-real.json`).

## 1. Scale tiers

| Tier | Students | Submissions (items in the old payload) |
|---|---|---|
| small | 30 | 893 |
| medium | 330 | 9,119 |
| large | 1,000 | 23,186 |
| xlarge | 3,330 | 76,803 |

## 2. What the two pages did before

### 2.1 `/tutor/dashboard` — 12 API calls
`/identity/refresh`, `/users/me/profile`, `/students/me/notifications/unread-count`, `/tutors/me/profile`,
`/tutors/me/classes/summary`, `/tutors/me/classes?tab=today`, `/tutors/me/courses`,
`/analytics/tutors/me/course-learners`, `/assignments`, **`/tutors/me/assignments/submissions`**,
**`/tutors/me/students`**, **`/analytics/tutors/me/students`**.

The three bold calls are the problem. The dashboard needs: total students, number of assignments, a pending-evaluation
count, the five oldest pending submissions, eight recent activity entries and five recent enrolments. It was getting
them by downloading every submission, every enrolment record and every student overview and reducing them in the browser.

| Tier | Largest response | Total API bytes | Notes |
|---|---|---|---|
| small | 694 KB | 928 KB | |
| medium | 6,659 KB | 7,958 KB | |
| large | **15,880 KB** | 19,557 KB | the "about 16 MB" in the sprint brief |
| xlarge | 52,744 KB (service level) | 11,957 KB as read by CDP | CDP could not read the 52 MB body, so the browser figure is **under-reported**; use the service-level figure |

### 2.2 `/tutor/students` — 9 API calls
The same heavy calls, plus `course-learners` and `/tutors/me/courses`. The page then filtered, searched and sorted the whole
list in the browser and rendered **every** student: 1,000 rows and 48,399 DOM nodes at large, 3,330 rows and 160,239 nodes at
xlarge. Main-thread blocking (sum of long tasks minus 50 ms each) was 3.0–6.8 s at large and 9.9 s at xlarge.

## 3. Backend audit (service level, `connection_limit=1`, as production)

| Endpoint | Statements | Wall p50 large | Wall p50 xlarge | Response large | Response xlarge |
|---|---|---|---|---|---|
| `GET /tutors/me/assignments/submissions` | 6 (12 at xlarge) | 1,373 ms | 5,629 ms | 15,880 KB | 52,744 KB |
| `GET /tutors/me/students` (records) | 8 | 1,356 ms | 6,280 ms | 2,644 KB | 8,805 KB |
| `GET /analytics/tutors/me/students` (overviews) | 2 | 828 ms | 2,680 ms | 524 KB | 1,756 KB |
| `GET /assignments` (tutor list) | 2 | 8 ms | 7 ms | 85 KB | 85 KB |

* No pagination, no row cap on submissions or students; payload and server heap grow linearly with data
  (heap peak growth 7 MB large, 22 MB xlarge for submissions alone).
* `/analytics/tutors/me/students` runs the PERF-005 aggregate: a single heavy statement (about 2.4 s of DB time at xlarge).
  The roster only needs `completion` and `lessonsCompleted`, so the new roster deliberately does **not** call it.
* No N+1 was found in these endpoints (statement counts are constant in the number of students), but each statement
  is serialised by Prisma `connection_limit=1`, and on the production topology (Browser → Vercel `bom1` → API `iad1` →
  Supabase pooler in Tokyo) every sequential statement is a cross-region round trip.

## 4. Frontend audit

| Finding | Where | Effect |
|---|---|---|
| Dashboard reduces full payloads for six numbers/lists | `components/tutor/dashboard.tsx` + `hooks/tutor.ts` | 16–52 MB downloaded, parsed, then thrown away |
| Whole roster held and rendered | `components/tutor/students/roster.tsx`, `hooks/students.ts` (`useRoster`) | O(students) DOM, 3–10 s blocking |
| Client-side filter / search / sort on full arrays | `lib/students.ts` (`rosterRows`, `filterRoster`) | recomputed on each keystroke over the full set |
| Grouping submissions with array spread | `useTutorSubmissions` | quadratic copy (`[...prev, row]` per row) |
| Search not debounced | roster | a recomputation per key |
| Course learner list fetched only to count learners | `useTutorCourses` default | an extra heavy call on the dashboard |
| Query keys are stable (`[user?.id, path]`) and requests are deduplicated by TanStack Query | `components/query.tsx` | **no defect** — kept |

## 5. Database audit

* Existing indexes are sufficient for the new queries at 3,330 students (see PERFORMANCE-COMPARISON). **No index was added
  and no migration was created or applied.**
* Raw SQL was used for the two new reads because a single statement with CTEs replaces what would otherwise be 6+
  sequential Prisma statements plus in-process aggregation. Justification, in line with the sprint rules:
  parameterised only (`Prisma.sql`, every value a bind parameter, no string-built SQL), covered by a real-PostgreSQL spec
  and an equivalence oracle against the old payloads.

## 6. Out of scope (recorded as candidates, not touched)

1. Tutor assignments page issues about 40 `/courses/:id` calls.
2. Student detail page still uses the full submissions endpoint and `useStudentWork`.
3. `/tutor/courses` still uses `course-learners`.
4. General course analytics, single-student / parent / admin analytics.
5. Index proposals (earlier sprints' migration proposals remain unapplied).
6. Vercel region alignment (Browser→`bom1`→`iad1`→Tokyo).
7. Folding `tutorCourseIds` into the new SQL to make each endpoint a **single** statement. It would remove one modeled
   round trip (about 0.75 s) but duplicates the shared access rule in SQL; it needs a deliberate review of that rule first.
8. UI redesign.
