# EDU-PERF-002 — Student dashboard (page and `GET /students/me/dashboard`)

## Result (simulated remote DB, ≈ 80 ms RTT, `connection_limit=1`)

| `GET /students/me/dashboard` | Cold | Warm p50 | Warm p95 | Queries | Target |
|---|---:|---:|---:|---:|---|
| Baseline | 2 819 ms | 2 017 ms | 2 121 ms | 20 | p95 < 500 ms |
| After (back-to-back, N=10) | 821 ms | 605 ms | 722 ms | 7 | |
| After (spaced 3 s, N=20) | 825 ms | 603 ms | 691 ms | 7 | |
| Local, no delay: before → after | 45 → 44 | 34 → 37 | 45 → 42 | 20 → 6 | |

**API p95 target (< 500 ms): NOT MET in the simulation.** It is **3× faster** (p95 2 121 → ≈ 700 ms; queries 20 → 7) but still above 500 ms. Seven sequential statements × ≈ 85–90 ms each is the floor for this design on this simulated link: reaching < 500 ms needs ≤ 5 statements or a lower round trip. Locally the endpoint is 37–42 ms, so the remaining cost is round trips, not compute. The levers left are listed below; they were not taken because they either change the response contract or need infrastructure outside this sprint.

Evidence: `endpoints-baseline-sim.json`, `endpoints-final-sim.json`, `endpoints-final-sim-spaced.json`, `sql-*.json` (the 7 statements, in order).

## What the statements are now

Local (no delay), 6: the authentication guard's single `findAuthContext` read; `getDashboardBasics` (account + common profile + student profile in one read); student enrolments (with pathway/level); course enrolments; group memberships; calendar events (limit 10, no count). The simulated link shows 7 because a `SELECT 1` connection probe precedes the request on the delayed connection (visible in `sql-final-sim.json`; it costs one round trip there).

Before (20): the same reads preceded by **two** student-profile upsert transactions (`BEGIN`, 3 statements, `COMMIT` each — profile creation ran on every call, twice), then enrolments, course enrolments, memberships, the calendar page **plus** a `COUNT(*)`, then separate `user_profiles`, `users`, `user_roles` and `roles` reads for the profile-completion and role data (`sql-baseline-sim.json`).
## API changes

* `students.repository.ts` — `getDashboardBasics(userId)`: one `users ⟕ user_profiles ⟕ student_profiles` read replaces three; `getOrCreateStudentProfile` reads first and only upserts when the profile is missing (the upsert ran on every call before).
* `students.service.ts` — `getDashboard(userId, roles)` uses the basics when the repository offers them (falls back to the old separate reads otherwise, so in-memory test doubles are unchanged); `getProfileCompletion` and the dashboard share one pure `completionOf(...)`; pathway/level lookups for the academic contexts are de-duplicated and batched.
* `calendar.repository.ts` — `listEvents({ withoutTotal: true })` skips the `count` query; the dashboard uses it (it needs the next 10 events, not a total).
* `students.controller.ts` — passes the authenticated user's roles (already on the JWT) into the service instead of re-reading them.
* Contract: response shape and fields are unchanged; `calendar` `total` on the dashboard is the number returned (≤ 10) rather than the all-time total — the web client does not read it.

## Page (web) changes

The dashboard's data falls into three groups; this sprint changed how the *secondary* and *background* ones are fetched and reserved space for them, and left the critical ones as they were:

| Group | What | Handling |
|---|---|---|
| Critical (what the page is for) | course/learning stat cards, continue-learning, enrolled courses | unchanged; space is reserved (`StatCard` `reserveNote`) so the note line arriving later does not move the cards |
| Secondary | `activeContext` ("Level · Pathway") from `/students/me/dashboard` | its line now has `min-h-4`, so it appears without shifting the date line |
| Background | the unread-notifications badge | now `/students/me/notifications/unread-count` (2 statements, 105 B) instead of the whole inbox (28 statements, 18–60 KB). Same change on the tutor dashboard |

This was the largest page-level waste: on every dashboard load the browser fetched the full inbox — including the records look and a 100-item page — to read one number.

Not done (and why): a single combined "dashboard summary" endpoint that returns the stat-card data, context and unread count in one call would remove the remaining fan-out, but it changes the API contract and the cards' loading/error semantics; recommended as a follow-up, not forced into this sprint. No data is faked or filled in: when an endpoint fails the existing error states render, and a card without data still shows its loading placeholder.

## Remaining levers for the < 500 ms API target

1. Fold `student_enrolments`, `student_course_enrolments` and group memberships into one read (4 → 1 statement; estimated ≈ −250 ms at this RTT, not measured), or reduce the auth guard to one statement.
2. Co-locate the API and database (same region). The assumed 80 ms RTT is the dominant factor; by arithmetic, at 20 ms RTT the current 7 statements would take ≈ 150 ms (an estimate, not a measurement).
3. Raise `connection_limit` above 1 (with the pooler's limits in mind) so independent reads can overlap.

## Tests

* `students-dashboard.db.spec.ts` (real DB): `getDashboardBasics` equals the separate reads, reports missing profiles as `null`, never returns another person's data, and a second `getOrCreateStudentProfile` creates nothing.
* `students.service.spec.ts` / `students.integration.spec.ts` (existing, unchanged, passing): dashboard shape, profile-completion, authorisation (a student reads only their own).
* Web: Vitest 414 passed; the mocked student-dashboard specs pass except the pre-existing navigation-label failure (see regression results).
