# EDU-ASSIGN-002 — HTTP security results

All executed over HTTP against the real database. Raw rows: `docs/evidence/EDU-ASSIGN-002/http-results.json`. No vulnerability was found, so no fix was made.

| Check | Expected | Actual | Result |
|---|---|---|---|
| Overview / options / eligible-students without a token | 401 | 401 ×3 | PASS |
| Same endpoints as a student | 403 | 403 ×3 | PASS |
| `eligible-students?courseId=not-a-uuid` | 400 | 400 | PASS |
| Search `' OR 1=1 --`, 5000-char search | no rows / 200, no error | `[]` / 200 | PASS |
| Foreign or non-existent course on eligible-students | 403 | 403 ×2 | PASS |
| Tutor A creates in Tutor B's course | 403 | 403 | PASS |
| Tutor A assigns Foreign (not on A's course) | 403 | 403 | PASS |
| Tutor A assigns Priya inside the Maths course (enrolled elsewhere) | 403 | 403 | PASS |
| Tutor B creates under Tutor A's course; student creates; anonymous creates | 403 / 403 / 401 | same | PASS |
| After all refused creations, assignments in DB | 0 | 0 | PASS |
| Draft assignment visible to a student | 404 | 404 | PASS |
| Unrelated students (Priya, Foreign): list excludes it; detail | excluded; 403 | same | PASS |
| Rahul reads Amit's submission status | 403/404 | refused | PASS |
| Amit PATCH / resubmit Rahul's submission | 403/404; data unchanged | refused; unchanged | PASS |
| Student evaluates own work; Tutor B evaluates; anonymous evaluates | 403 / 403 / 401 | same | PASS |
| Tutor B reads, lists submissions, edits, cancels Tutor A's assignment | 403 ×4 | 403 ×4 | PASS |
| Student reads tutor detail, lists all submissions, cancels | 403 ×3 | 403 ×3 | PASS |
| Marks above maximum | 400 | 400 | PASS |
| Student edits graded submission / marks | refused; mark stays 85 | refused; 85 | PASS |
| Private tutor notes in any student response | absent | absent | PASS |
| Amit's detail contains Rahul's data | no | no | PASS |
| Parent: unlinked → 403; linked without VIEW_ASSIGNMENTS → 403; after student grants → 200 with only that child; other child → 403; parent grading → 403 | as stated | same | PASS |

Answer keys: assignments have no answer-key field, so "unpublished answer keys" applies to examinations, covered by the existing examination security specs in the full run (all passed). No new test was written for it.
Not covered: file-upload attachment access (existing `file-security.spec.ts` passed in the full run), and brute-force/rate-limit behaviour (throttler disabled in the spec).
