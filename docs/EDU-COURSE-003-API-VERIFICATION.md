# EDU-COURSE-003 — API verification (real HTTP, real PostgreSQL)

Spec: `services/api/src/modules/course-admin/tests/course-lifecycle.db.spec.ts`.
Command: `$env:TEST_DATABASE_URL='postgresql://…@127.0.0.1:54329/course003'; npx jest src/modules/course-admin/tests/course-lifecycle.db.spec.ts --runInBand`
Result: **25 / 25 passed; 111 logged requests, 0 failures** (`docs/evidence/EDU-COURSE-003/http-results.json`, sanitised: status and message only).

| Area | Result |
|---|---|
| Tutor A options = Maths + Physics; Tutor B = Chemistry only; anonymous 401; student 403 | PASS |
| Create: unauthorised subject 403; missing/short title, bad subject id, injected `status` 400; student 403; anonymous 401; nothing written | PASS |
| Drafts persist as DRAFT/DRAFT; expertise link created | PASS |
| Own draft readable and editable; Tutor B/student/anonymous refused (read, version list, module, lesson, add module) | PASS |
| Submit without lesson content 400; B/student/anonymous refused; malformed id 400 | PASS |
| Submit → version IN_REVIEW, course stays DRAFT | PASS |
| Repeat submit 409, still one pending review, one version | PASS |
| Edit lesson/module while IN_REVIEW 409 | PASS |
| Review queue: anonymous 401, tutor/student 403, admin lists the submission | PASS |
| Request changes → version DRAFT, notes stored; tutor sees `CHANGES_REQUESTED` + feedback, no reviewer id; Tutor B 403 | PASS |
| Resubmit; tutor/student/anonymous/Tutor B cannot approve; second admin approves; version APPROVED, course still DRAFT | PASS |
| Invalid transitions: approve twice 404, reject after approve 404, resubmit/edit APPROVED 409 | PASS |
| Tutor/student/anonymous cannot publish (both endpoints), unpublish, archive, or PUT the course | PASS |
| Submitted-but-unapproved publish 409 (both endpoints); status unchanged | PASS |
| Admin publishes approved course; second publish 409; course+version PUBLISHED with `publishedAt` | PASS |
| Audit trail holds SUBMIT_CONTENT_REVIEW, REJECT_CONTENT, APPROVE_CONTENT, COURSE_PUBLISHED (actor = admin); tutor cannot read it | PASS |
| After restart of the app, course still PUBLISHED, reviews retained | PASS |

Not verified here: reviewer-self-approval by a *submitting admin* (no test submits as an admin).
