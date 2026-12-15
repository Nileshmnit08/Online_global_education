# EDU-COURSE-005 – Student experience

No student UI code was changed; the existing pages were verified against real data.

Verified in the browser (real API, throwaway DB):
- Student sees only the published version's modules/lessons; the tutor's draft module ("Applications") is invisible until an administrator publishes.
- After publish the new structure appears in `/student/courses/:id/curriculum`.
- Lesson page shows title, text block, "Open linked content" link (http/https only via `safeUrl`) and attached materials.
- Previous / Next lesson navigation works; Mark Complete records progress via the existing progress system ("Completed" shown, module counts update).
- Not-enrolled student: "You don't have access to this course" (HTTP 403 underneath).
- Mobile (390 px): curriculum collapses above the lesson, no horizontal overflow.

Known behaviour: progress is per course version, so a newly published version starts with fresh lesson progress (see DATA-MODEL-AUDIT gap 3). Stored (uploaded) files cannot be downloaded because no storage service exists; link materials work.
