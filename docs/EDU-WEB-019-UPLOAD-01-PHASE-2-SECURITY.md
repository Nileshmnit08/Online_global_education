# EDU-WEB-019-UPLOAD-01 Phase 2: Security Containment

**Date:** 13 December 2026. **Result:** the confirmed vulnerabilities are closed in the working tree. **Not committed or deployed**, so a running deployment is unchanged.

## Fixes

| Finding | Fix |
|---|---|
| F3, F6 download of others' and unattached files | A file that is not yours is readable only if something shares it with you (below); otherwise 403 |
| F4 attaching another student's file | Only your own uploads can be attached; others answer 404, like a missing file. Checked before anything is written, on new draft, edit and resubmit |
| F5 completion without a file | Completion is refused (409) while there is no storage; the browser can no longer send a scan result (400) |
| F9 default signing secret | Removed. Without a configured secret, a random one is used per process |

## Who can download a file

| File | Who |
|---|---|
| Any | Its owner, and administrators |
| Work a student handed in | Tutors assigned to that course |
| Assignment handout | Students the published assignment targets; the course's tutors |
| Lesson file | Students enrolled in the course, once the lesson is published; the course's tutors |
| Anything else | Nobody else |

The earlier institution, admin-only and tutor-only restrictions still apply.

## Test results

| Check | Result |
|---|---|
| Real API and database (`security-probe.js`) | 28 of 28 pass |
| New unit tests | 9 pass (`file-access.spec.ts`, `file-security.spec.ts`) |
| All API tests | 65 suites, 172 tests pass |
| API type check and build | Pass |
| Full browser regression | 467 mocked tests pass (117 database specs skipped there); all 113 tests in the 17 database suites pass |

The required cases: own file (200), another student's download (403), another student's attach (404), anonymous download (401), invalid reference (404), unverified completion (409). Written answers still save and submit.

## Tests I changed

- `assignments.integration.spec.ts` expected the browser to be able to declare a file clean. It now expects 400 and 409.
- `learning-content.service.spec.ts` had a student read an unshared file. The file is now handed out to the student first.

## Behaviour changes

- A tutor can no longer download another tutor's unshared library file.
- A parent cannot download a child's submitted file. No parent screen offered this.
- Upload completion always refuses. Uploads already failed one step earlier, so no working feature is lost.

## Still open

| Item | Detail |
|---|---|
| **Tutor assignment rule is too broad** | A tutor who is an active instructor of **any** group counts as assigned to **every** course, so can download any submitted work. This existing rule also governs marking and course editing. Not changed here; needs your approval |
| Tutor course claim (EDU-WEB-015) | A tutor can claim a course ID. Same effect |
| F11 tutor upload completion | Still trusts the browser for the tutor's own files. Not tested |
| Tutor attaching an unsubmitted student file to a lesson | Needs the file's ID. Not tested |
| F1, F2 uploads and storage | Unchanged until the storage design is approved |

Production data was not inspected.
