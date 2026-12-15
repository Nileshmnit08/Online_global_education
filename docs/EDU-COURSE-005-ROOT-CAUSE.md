# EDU-COURSE-005 – Root causes found

All found by real-DB HTTP probes (`course-content.db.spec.ts`) and the browser run. Nothing needed a migration.

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| R1 | Creating/updating a lesson with block type CALLOUT, LINK, RICH_TEXT, CODE, FORMULA, ACTIVITY_REFERENCE returned **500** | DTO/interface accepted 16 block types; DB CHECK `lesson_content_blocks_block_type_check` (migration 0024) allows 10 | DTO and `ContentBlockType` aligned to the 10 DB values; invalid type now **400** |
| R2 | Lesson created at an occupied `sequenceNumber` returned **500** | unique `(moduleId, sequenceNumber)` violated | append at max+1, then insert at requested position (`resequenceLessons`); same for modules |
| R3 | Failed lesson content update **erased existing blocks** | `replaceLessonContentBlocks` deleted, then created non-atomically | delete+create in one `$transaction`; duplicate block positions rejected up front (400) |
| R4 | Several open drafts of one course could exist | `createDraftVersion` had no guard | 409 if a DRAFT/IN_REVIEW/APPROVED version exists |
| R5 | After publishing v2, v1 stayed PUBLISHED | publish did not retire the previous version | previous PUBLISHED version archived (audit `ARCHIVE_COURSE_VERSION`, reason `superseded`) |
| R6 | Tutor dashboard API had no subject, module count, completion | `tutorWorkspace.courses()` did not return them | added `subjectName`, `moduleCount`, `workingVersionStatus`, `contentLessons`, `lessonsWithContent` (existing fields unchanged) |
| R7 | UI said lesson reorder fails and review submit is unavailable | stale notes; server paths work | reorder and "Submit changes for review" enabled and covered by tests |

Not a defect, a limitation: file upload has no storage service (see FINAL-REPORT).
