# EDU-COURSE-005 – Data model audit and feature mapping

No schema change, no migration. Existing models and routes are reused; no parallel module/lesson/resource/progress infrastructure was added.

## Feature → model → API
| Feature | Model | Routes (`api/v1`) |
|---|---|---|
| Version / draft / publish | `CourseVersion` (DRAFT, IN_REVIEW, APPROVED, PUBLISHED, ARCHIVED; unique `courseId+versionNumber`) | `courses/:id/versions` (POST with `cloneFromVersionId`), `content/:id/submit-review\|approve\|reject`, `courses/:cid/versions/:vid/publish\|archive` |
| Modules | `CourseModule` | POST `courses/:id/modules`, PATCH/DELETE `modules/:id`, PATCH `modules/:id/reorder` |
| Lessons | `CourseLesson` (unique `moduleId+sequenceNumber`; lessonType, learningObjectives JSON, isPreview, isMandatory) | POST `modules/:id/lessons`, GET/PATCH/DELETE `lessons/:id`, PATCH `lessons/:id/reorder` |
| Lesson content | `LessonContentBlock` (unique `lessonId+sequenceNumber`) | via lesson PATCH (`contentBlocks`) |
| Materials | `LearningResource`, `LessonResourceLink` | `resources/external`, `resources/upload/initiate\|complete`, GET/PATCH `resources`, POST/DELETE `lessons/:id/resources` |
| Review audit | `ContentPublicationReview`, `ContentAuditLog` | same review routes |
| Progress | `StudentCourseProgress` (per version), `StudentLessonProgress` (no FK to lessons), `StudentModuleProgress` | `learning/lessons/:id/start\|heartbeat\|complete`, `learning/progress/courses/:id` |
| Dashboard | existing `tutor-workspace` | GET `tutors/me/courses` |

Ownership: `tutorCourseIds()` / `isTutorAssignedToCourse`. `assertVersionEditable` returns 409 for PUBLISHED/ARCHIVED/IN_REVIEW/APPROVED.

## Supported types (not invented)
- Lesson types: TEXT, VIDEO, DOCUMENT, AUDIO, INTERACTIVE, PRACTICE, MIXED.
- Block types (DB CHECK): TEXT, VIDEO, AUDIO, PDF, DOCUMENT, PRESENTATION, IMAGE, EXTERNAL_LINK, DOWNLOADABLE, INTERACTIVE. The tutor UI edits TEXT and EXTERNAL_LINK and preserves all other blocks.
- Resource types: VIDEO, AUDIO, PDF, SLIDES, WORKSHEET, IMAGE, REFERENCE_LINK, CODE_ARCHIVE, DATASET.

## Deletion and student progress
Deletes apply to the draft only. Published versions are immutable (409), so students' progress is never destroyed. `StudentLessonProgress` has no FK to lessons, so rows survive lesson deletion (verified in the DB spec). The existing archive approach is used for retired versions.

## Gaps
1. **Module learning objectives:** no column. `academicUnitId` could link `LearningObjective`, but that is the admin academic structure. UI keeps objectives in the module description. Smallest safe design if wanted later: a nullable `learningObjectives Json` on `CourseModule` (needs a migration and approval).
2. **File upload:** no storage service (see FINAL-REPORT).
3. **Progress is per version:** lesson ids differ in a new version, so a student's lesson progress does not carry into a newly published version. Documented behaviour; a carry-over mapping would need design and approval.
4. **Edit Course (title/metadata):** admin-managed; the tutor dashboard offers Manage Content, Preview, Submit for review but not metadata editing.
5. **Preview** shows the published version only, not the working draft.
6. Public-web `TutorCourseContentManager.tsx` still offers RICH_TEXT; it now gets a clear 400 instead of 500 (unchanged, out of scope).

## Published-content safety design (existing, verified)
Tutor creates a draft clone → edits only the draft → submit-review → administrator approves → administrator publishes → previous version archived. Students keep seeing the old version until publish.
