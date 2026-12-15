# EDU-COURSE-005 – Security results

All checks are real HTTP requests (supertest on AppModule) against a throwaway PostgreSQL; see `docs/evidence/EDU-COURSE-005/http-results.json`.

| Check | Result |
|---|---|
| Tutor B cannot read/modify tutor A's course, modules, lessons, versions, resources | PASS (403/404) |
| Students and anonymous users cannot create/update/delete/reorder/submit content | PASS |
| ID bypass: module/lesson/version ids from another course used with own course id | PASS (refused; target unchanged) |
| Invalid sequences: duplicate lesson position, duplicate block position | PASS (no 500; contiguous order kept; block duplicate 400) |
| Invalid block type | PASS (400, previously 500) |
| Failed content update does not erase existing content | PASS (transactional) |
| Unauthorized delete of module/lesson | PASS (refused, rows intact) |
| Published/archived/in-review version edits | PASS (409) |
| Second open draft | PASS (409) |
| Draft content invisible to students (outline, tree, lesson by id; explicit versionId → 403) | PASS |
| Non-enrolled student denied lessons and resources | PASS |
| Tutor-only materials hidden from enrolled students | PASS |
| Upload validation: exe, wrong MIME, oversize refused; students refused | PASS |
| Non-http(s) URLs on external materials (`javascript:`, `ftp:`, plain text) | PASS (400 from the API) |
| `javascript:` URL inside a lesson EXTERNAL_LINK block | API accepts either 201 or 400 (the check allows both); the tutor UI refuses it, and the student page renders links only through `safeUrl`. Whether the API stores it verbatim was not asserted |
| File access/download | Cannot be tested: no storage service (BLOCKED) |

Residual: a server-side http(s) check on lesson block link URLs is recommended (not changed here).
