# EDU-WEB-018 Audit Report: Lesson Player & Learning Progress

State of the code before this sprint's changes.

## Gate

EDU-WEB-017 reports are present: **PASS WITH LIMITATIONS** (13 December 2026). The gate is met.

## What already existed

Most of the learning experience was already built.

| Area | Existing |
|---|---|
| Models | Course versions, modules, lessons (objectives, mandatory flag, duration), content blocks, resources, lesson/module/course progress, learning events. Progress is unique per student and lesson |
| APIs (`/learning`) | course list, outline, continue, lesson payload, start, heartbeat, complete, resources, course and lesson progress, history |
| Access rules | Active enrolment, published version, institution scope, course access rule. Student comes from the token |
| Web | `/student/learning/:lessonId` with curriculum, text content, video, materials, previous/next, Mark Complete; curriculum and materials pages |

## Media infrastructure: the main gap

**There is no file storage behind uploaded media.** The storage adapter signs links to a placeholder host (`storage.private.edu-platform.internal`); no service receives or serves files.

| Content | Works today |
|---|---|
| Text lessons | Yes |
| Video or files linked from an external address (added through the API) | **No at audit time**, see the correction below |
| Uploaded video, PDF or other files | **No** |
| Adding any video or file in the admin screens | No: they create text lessons only |

**Correction, found during testing:** this audit first recorded linked videos as working, from reading the code. Running it showed that creating any resource failed with a server error: the service saved status `ACTIVE`, which the database rejects (it allows `DRAFT`, `READY`, `ARCHIVED`). The unit tests use an in-memory store without that rule. Fixed in this sprint without a schema change; linked videos and files now work.

Per the sprint's rule, no storage or hosting was designed or built. The sprint covers the content types that work; hosted media needs a Product Owner decision.

## Other gaps

| # | Gap | Plan |
|---|---|---|
| 1 | No `/dashboard/courses/:courseId/learn` address or "resume this course" page | Add |
| 2 | Lesson page has no course header, tutor, overall progress or progress panel | Add |
| 3 | Learning objectives are not shown | Add |
| 4 | Saved video position is never applied | Add |
| 5 | A failed video offers no retry | Add |
| 6 | After a course is republished, the course list can show the old version's progress | Fix (API) |
| 7 | Completing an already completed lesson adds another "completed" history event | Fix (API) |
| 8 | Creating a video or file resource always fails (found during testing) | Fix (API) |

**No database change is needed.**

## Not supported by the backend (left out)

- Lesson locking or ordering rules: none exist, so there is no locked indicator.
- Personal notes: no model or API. Future work.
- Discussion and Q&A: out of scope.

## Behaviour that needs a Product Owner view

- A course access rule of "public" or "enrolment not required" lets a signed-in user open lessons without enrolling. This is the existing rule and was not changed.
- Unpublishing or archiving a course leaves it readable by enrolled students. Confirmed in testing; this was a deliberate EDU-WEB-015 choice ("learners already enrolled keep it").

## Proposed API contracts

The suggested `/api/student/*` routes would duplicate the existing `/learning` routes. None were added.
