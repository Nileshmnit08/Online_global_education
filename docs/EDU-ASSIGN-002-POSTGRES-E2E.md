# EDU-ASSIGN-002 — Real PostgreSQL end-to-end

Spec: `services/api/src/modules/assignments/tests/tutor-assignments.db.spec.ts` (real NestJS HTTP via supertest, real schema).
Log: `docs/evidence/EDU-ASSIGN-002/jest-tutor-assignments-db.log`. Result: **25 / 25 passed.**

Identities: Tutor A (Mathematics + Physics courses), Tutor B (Chemistry course), Rahul + Amit (Maths), Priya (Physics), Foreign (Tutor B's course only), admin, two parents.

| Scenario | Result |
|---|---|
| Options: Tutor A sees exactly Mathematics + Physics and their two courses; Tutor B sees only Chemistry; no foreign ids in A's response | PASS |
| Eligible students: Maths course → Rahul, Amit only; all courses → Rahul, Amit, Priya; Foreign never appears; search "rahul" → Rahul; response has only `studentId,name,studentCode,courses` | PASS |
| A. Create via `POST /assignments` for Rahul + Amit (DRAFT, invisible to students), publish; DB shows one assignment, `createdBy` Tutor A, two STUDENT targets | PASS |
| Overview: Tutor A → 1 assignment, 2 pending; Tutor B → 0 | PASS |
| B. Rahul and Amit both see it; Priya and Foreign do not (list excludes, detail 403) | PASS |
| B. Each submits different text; DB has two separate rows; Amit had no row until he started | PASS |
| C. Rahul graded 85 → Amit still SUBMITTED with no evaluation; overview shows 1 evaluated + 1 submitted; Amit then graded 62 with own feedback; both persisted separately | PASS |
| D. Application closed and re-created: assignment, 2 submissions, both grades and feedback unchanged | PASS |
| Cancel: submissions and evaluations preserved | PASS |

"Restart" = closing the Nest application and booting a new one against the same database (same process, new app instance), not an OS-level process restart.
Per-request evidence (status, expected, actual, sanitised error): `docs/evidence/EDU-ASSIGN-002/http-results.json` (62 requests, 0 FAIL).
