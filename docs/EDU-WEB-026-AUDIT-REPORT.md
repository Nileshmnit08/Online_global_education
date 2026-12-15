# EDU-WEB-026 Tutor Courses, Teaching Services: Audit Report

Audited from the code before any change. The live site's data and the live database were not accessed.

## Root cause

**No screen could create a teaching service.** The API has `POST /tutors/me/services`, pricing and subject endpoints, but neither web app called them. A tutor could only list services, submit them and deactivate them, so for a tutor using the site the list could never be anything but empty. Weekly availability and course assignments are separate records and never create a service.

Two further defects in the same component (`apps/public-web/.../TutorServicesDashboard.tsx`, embedded into `apps/web` `/tutor/courses`):

| Defect | Effect |
|---|---|
| The list started empty and the message was shown whenever it was empty | "No teaching services configured yet." appeared while still loading |
| Only a successful response was handled (`if (res.ok)`) | Any failure (403, 404, 500, network) showed the same message |
| Publish and deactivate ignored the response | "Submit for Approval" without a price did nothing and said nothing |

**Not established:** whether the live API is also failing on this request. The old screen would show the same message either way. The new screen shows the error, so this will be visible after release. It would fail if migrations `0018` or `0020` were missing on the live database.

## Causes ruled out

| Suspected | Finding |
|---|---|
| Wrong endpoint or response shape | `GET /tutors/me/services` returns `{ services }`, which the component read correctly |
| User ID and tutor profile ID mixed up | The service looks up the profile from the signed-in user and queries by profile ID |
| Schema or query mismatch | The new database test runs the real queries against the migrations and passes |
| Tutor grants themselves a course | Already refused: only an administrator can link expertise to a course |

## Other findings

1. The service routes had no role restriction. A non-tutor was stopped only by having no tutor profile.
2. Creating a service did not check that a linked course was one the tutor teaches.
3. A deactivated service could not be reactivated.
4. `PUT /tutors/me/services/:id` can change the title and description of an approved service without new approval. **Not changed; needs a decision.**

## What already existed and was reused

`tutor_services` with pricing, durations, languages, capacity and policies (migration 0020); `tutor_subject_expertise` (0018); administrator approval screen; `tutorCourseIds` (which courses a tutor teaches); availability; enrolment and lesson progress; class records (EDU-WEB-025). No database change is needed.
