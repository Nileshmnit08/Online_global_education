# EDU-PERF-006 — Security Regression

Scope: the two new endpoints, `GET /api/v1/tutors/me/dashboard/summary` and `GET /api/v1/tutors/me/students/roster`, and the
unchanged old endpoints they sit beside. Run against the running API with a real PostgreSQL (xlarge tier, 3,330 students) with
synthetic accounts: tutor A, tutor B (no students of A), a tutor with no courses, an admin, a student and a parent.
Raw results: `docs/evidence/EDU-PERF-006/after/http-xlarge.json` (`securityMatrix`, **37 checks, 0 failures**).

## 1. How access is enforced (unchanged model)

* The controller is `@Roles('TUTOR','TEACHER')`. Both new routes live in it and add no new role.
* The tutor is **always the signed-in user**; neither route accepts a tutor or user id from the client.
* Every row comes from `tutorCourseIds(prisma, tutorUserId)` — the same shared access rule the old endpoints use — and the
  SQL filters on that id list **and** on `created_by = tutor` for assignments. With an empty list the function returns the
  empty result without issuing SQL.
* Every user-supplied value is a bind parameter (`Prisma.sql`); sort is an allow-list (`id|progress|attention`) mapped to
  fixed SQL fragments; search is matched with `position()` / `left()`, not `LIKE`, so `% _ \ '` are literal.
* Both responses carry `Cache-Control: private, no-store` (per-tutor data must not be stored by a shared cache).

## 2. Results

| # | Check | Expected | Result |
|---|---|---|---|
| 1–2 | anonymous → summary, roster | 401 | PASS |
| 3–4 | student → summary, roster | 403 | PASS |
| 5–6 | parent → summary, roster | 403 | PASS |
| 7–8 | invalid bearer token → summary, roster | 401 | PASS |
| 9–10 | `Cache-Control` on summary and roster | `private, no-store` | PASS |
| 11 | tutor with no courses: summary is all zero / empty | zeros | PASS |
| 12 | tutor with no courses: roster empty | `total 0` | PASS |
| 13 | tutor B roster shares **none** of tutor A's students | 0 overlap | PASS |
| 14 | tutor B summary is not tutor A's totals | differs | PASS |
| 15 | tutor B summary contains none of A's pending submissions | 0 | PASS |
| 16 | tutor B filters by **A's `courseId`** → empty, not A's data | 200, total 0 | PASS |
| 17 | tutor B searches A's student **name** → none of A's students | 0 | PASS |
| 18 | tutor B searches A's student **id prefix** → none of A's students | 0 | PASS |
| 19 | tutor B with every filter set (`sort`, `band`, `attention`) → none of A's | 0 | PASS |
| 20 | tutor A `total` = number of distinct students paged through (page size 100) | equal | PASS |
| 21 | tutor A `totals.students` = `total` | equal | PASS |
| 22 | tutor A summary `students.total` = roster `total` | equal | PASS |
| 23–32 | roster rejects `pageSize=101`, `pageSize=0`, `page=0`, `page=abc`, non-UUID `courseId`, `sort=name;drop`, bad `band`, bad `attention`, 101-char `q`, unknown query parameter | 400 | PASS (all 10) |
| 33 | `pageSize=100` accepted | 200 | PASS |
| 34 | page past the end | 200, no items | PASS |
| 35 | search `'; DROP TABLE users; --` | 200, 0 rows, API still serves | PASS |
| 36 | old endpoints still answer tutor A | 200, 200 | PASS |
| 37 | old endpoints still refuse a student | 403, 403 | PASS |

Counts come only from authorised data: tutor A's summary student total equals the roster total and the number of distinct
students enumerated page by page, all inside tutor A's courses; tutor B's equivalents are computed from B's own ids.

## 3. Database-level regression (real PostgreSQL, Jest)

`services/api/src/modules/tutor-workspace/tests/tutor-overview.db.spec.ts` — hand-computed fixtures:
* every figure of the summary and roster (counts, status tallies, 5 oldest pending, 8 activity, 5 enrolments, attention flags);
* empty tutor and **tutor B isolation** (B sees none of A's rows, and A none of B's);
* paging, search (including `% _ ' \`), band / attention / course filters, ordering;
* parity with the old `workspace.students()` and analytics overview results;
* two statements per call.

**Mutation check:** removing `created_by` and the course filter from the SQL made 4 of these tests fail; both were restored.
Run result: 27/27 in `src/modules/tutor-workspace` on a fresh database.

## 4. Equivalence with the old payloads

`equivalence/eq-{small,medium,large,xlarge}.json`: the new endpoints compared with the **old** payloads run through the ported web
logic — dashboard fields; roster field-by-field for every student; 14 filter/sort/search variants; paging; totals.
**0 failures** at all four tiers (54, 54, 53, 53 checks). The tie-at-cutoff check is skipped at large/xlarge because the
generated data has tied timestamps (not a regression; it is covered in the DB spec).

## 5. Known behaviour differences (deliberate, documented)

1. Name order uses PostgreSQL `collate "C"` instead of the browser's `localeCompare`; accented or mixed-case names can order differently.
2. The pending count includes pending submissions from students no longer enrolled, as the old dashboard did.
3. The 5 oldest pending are tie-broken by `submitted_at asc nulls first, id`; the old client tie-break was insertion order.

## 6. Not tested / out of scope

* Production Supabase and production credentials: **not touched**.
* Admin: an admin token gets **403** on both new routes and on the old `/tutors/me/students` (checked once by hand, not in the 37-check matrix). No admin override was added.
* Rate-limit behaviour of the new routes beyond the existing global throttle: NOT TESTED.
