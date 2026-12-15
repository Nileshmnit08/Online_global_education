# EDU-COURSE-003 — Lifecycle results

Observed on the real database (API) and in the browser against the real API (UI):

| Step | API | UI |
|---|---|---|
| Tutor loads approved expertise | PASS | PASS (expertise cards) |
| Create course, saved as DRAFT, persisted | PASS | PASS |
| Retrieve and edit own draft | PASS | NOT TESTED (builder creates only; no edit screen) |
| Submit for review → IN_REVIEW; appears in admin queue | PASS | PASS ("Waiting for review" in `/admin/courses`) |
| Admin views details/curriculum | PASS | PASS |
| Admin requests changes → DRAFT + feedback | PASS | NOT TESTED (button built; not clicked in a browser) |
| Tutor sees changes-requested + feedback | PASS (new endpoint) | NOT BUILT (no tutor screen for it) |
| Tutor resubmits corrected course | PASS | NOT TESTED (builder cannot reopen a course) |
| Admin approves; persisted; **not published** | PASS | PASS (panel says so; Publish stays hidden until approved) |
| Approved but unpublished is invisible to students (catalogue, detail, content, versions, enrol) | PASS | PASS (explore search shows nothing) |
| Admin publishes (separate action) | PASS | PASS |
| Student A finds, opens, enrols; Student C sees it but gets no lesson body | PASS | PASS for find/open; enrol NOT TESTED in a browser |
| Draft / IN_REVIEW / REJECTED(→DRAFT) / APPROVED invisible to students | PASS | — |
| ARCHIVED invisible | NOT TESTED | — |

`CHANGES_REQUESTED` and `REJECTED` are not stored version states; "changes requested" is a review decision of REJECTED on a version that is back in DRAFT.
Still allowed by design: an admin may publish a never-submitted DRAFT directly (EDU-WEB-015 admin-created courses use this). That includes a tutor's unsubmitted draft. Needs your decision.
Known limitation: publishing an APPROVED *first* version through the version-level endpoint marks the version published but not the course; use the admin publish action.
