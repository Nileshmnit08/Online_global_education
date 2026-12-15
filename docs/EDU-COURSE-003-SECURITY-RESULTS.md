# EDU-COURSE-003 — Security results (HTTP level)

Evidence: `docs/evidence/EDU-COURSE-003/http-results.json` (method, sanitised path, expected, actual, error message).

| # | Case | Expected | Actual | Result |
|---|---|---|---|---|
| 1 | Tutor A approves own course | 403 | 403 | PASS |
| 2 | Tutor A publishes own course (admin + version endpoints) | 403 | 403 ×2 | PASS |
| 3 | Tutor A / student / anonymous read Tutor B's or any draft | 403 | 403 | PASS |
| 4 | Tutor B modifies A's module, lesson, adds module, adds content, submits | 403 | 403 ×5 | PASS |
| 5 | Student opens unpublished course by id (detail, content, versions) and enrols | 403/404/400 | refused; no enrolment row | PASS |
| 6 | Student on admin list/review queue/audit log | 403 | 403 | PASS |
| 7 | Tutor on admin course detail, review queue, audit log, approve/reject | 403 | 403 | PASS |
| 8 | Non-admin status change (publish/unpublish/archive/PUT) | 403 / 401 | as expected | PASS |
| 9 | Invalid transitions (approve twice, reject after approve, resubmit IN_REVIEW/APPROVED/PUBLISHED, publish unapproved) | 404/409 | as expected | PASS |
| 10 | Unauthenticated requests | 401 | 401 | PASS |
| — | Tutor injects `status:'PUBLISHED'` on create | 400 | 400 | PASS |
| — | Tutor edits content while IN_REVIEW or APPROVED | 409 | 409 | PASS (was a hole: D5) |
| — | Tutor reads another tutor's review feedback | 403 | 403 | PASS |
| — | Approval/publication recorded in the audit log | yes | yes | PASS |

Vulnerabilities found and fixed this sprint: D4, D5, D7, D8 (see root cause). Unresolved: admin can publish a never-submitted draft (by design, needs decision).
Not tested: rate limiting (disabled in Jest), file/resource scan states at publish, institution-scoped courses, a submitting admin approving their own submission.
