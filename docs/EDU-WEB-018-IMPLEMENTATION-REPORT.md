# EDU-WEB-018 Implementation Report: Lesson Player & Learning Progress

## Approach

The existing lesson page, curriculum tree, video player and `/learning` APIs were extended. No second player or progress system was created.

**No database change and no new API endpoint.**

## Student screens

| Route | Change |
|---|---|
| `/dashboard/courses/:courseId/learn` | **New**: redirects to the address below |
| `/student/courses/:courseId/learn` | **New**: opens the lesson where the student left off, or says there are no lessons |
| `/student/learning/:lessonId` | Course header (title, tutor, module and lesson counts, progress, back to My Courses), learning objectives, progress panel, resume and retry for video; lesson first and contents in a collapsible panel on small screens |

Already there and kept: curriculum with completed and current markers and per-module counts, previous and next, Mark Complete, text content and lesson materials, access-denied and retry states.

The route the sprint names sends the student to the existing lesson address, so each lesson keeps its own link.

## API fixes

| Fix | Effect |
|---|---|
| Resource status saved as `READY` (linked) or `DRAFT` (upload awaiting scan) instead of `ACTIVE` | Creating a video or file resource no longer fails |
| Course list reads progress only from the published version | A republished course no longer shows the old version's figures |
| Completing a completed lesson changes nothing | One completion record and one history event; first completion time kept |

## How progress works (existing rules, verified)

- Only mandatory lessons count. A course is complete when all of them are.
- Progress belongs to the course version. **Republishing a course starts students at 0% on the new version.**
- A video lesson with a stated length needs 80% of it watched before it can be completed.

## Files changed for this sprint

**API** (`services/api/src/modules`): `learning-delivery/learning-delivery.service.ts`, `learning-content/learning-content.service.ts`, new tests `learning-delivery/tests/course-version-progress.spec.ts` and `learning-content/tests/resource-status.spec.ts`.

**Web** (`apps/web`):

- New: `src/app/dashboard/courses/[courseId]/learn/page.tsx`, `src/app/student/courses/[courseId]/learn/page.tsx`, `src/components/course/LearningHeader.tsx`, `tests/lesson.test.ts`, `e2e/lesson-player.spec.ts`, `e2e/lesson-player-seeded.spec.ts`
- Changed: `src/app/student/learning/[contentId]/page.tsx`, `src/components/course/LessonVideo.tsx`, `src/components/course/CurriculumTree.tsx`, `src/lib/course.ts`, `src/lib/student.ts`

Nothing has been committed. The working tree also holds uncommitted work from EDU-WEB-014 to 017.

## Screenshots

`docs/frontend/screenshots/edu-web-018-*`. The video frame is black because the test clip has sound only.

## Known limitations

1. **No file hosting.** Uploaded video, PDF and other files cannot be served. A storage provider needs a Product Owner decision.
2. **No admin screen adds video or files.** Linked resources must be added through the API.
3. Watched time is reported by the browser (at most 60 seconds per report) and could be forged.
4. Republishing a course resets visible progress.
5. No lesson locking, notes, discussion or Q&A: not supported by the backend or out of scope.
6. A course marked public, or not requiring enrolment, can be read without enrolling (existing rule).
7. Video playback reports fill the learning history, which returns only the last 50 events. After long viewing, "Last completed lesson" on the dashboard may be missing.
8. Up to 15 seconds of viewing can be lost if the student leaves mid-play without pausing.
9. The tutor access hole reported in EDU-WEB-015 is still open. It should be fixed before deployment.
