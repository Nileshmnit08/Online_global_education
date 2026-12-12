# EDU-WEB-009 — Tutor Course Management, Curriculum & Teaching Materials

**Status: NOT COMPLETE.** Course pages, the curriculum editor (modules and lessons), materials management, enrolled students and preview are built and verified against the real API on a disposable database. Three required capabilities are blocked by backend defects that I confirmed and did not work around: uploading files or creating any material, sending a draft for review, and reordering lessons. There is also no chapter level for tutors. Per the sprint rules these are reported as gaps. Nothing was committed. No migration, `prisma db push` or reset was run. No live Supabase data was touched. All browser runs used a throwaway embedded PostgreSQL.

## 1. Prerequisites (§2)

EDU-WEB-008 is built, but itself NOT COMPLETE (course links are tutor self-declared, G1 below). The backend has a real content module (`learning-content`) with versions, modules, lessons and resources. It is documented below from the code and live probes (`verify-content*.js`, `content-probe*.txt`).

**The curriculum model is Course → Version → Module → Lesson → resource links.** There are **no chapters** in it. `CourseChapter` exists only in the admin academic structure (`/admin/academic/*`, permission `academic.manage`), which tutors cannot use. Chapter add/edit/delete/reorder is therefore not offered.

## 2. What was built

| Route | Content |
|---|---|
| `/tutor/courses` | Course grid. Search by title; filters for subject, **academic level** and status; sort by name or student count; **View course** |
| `/tutor/courses/[courseId]` | Course information, counts (modules, lessons, materials from the published version; enrolled students), version list, action links |
| `…/curriculum` | `CurriculumTree`, `ModuleEditor`, `LessonEditor`: expandable modules, add/edit/delete module, move module up/down, add/edit/delete lesson, confirmed deletes |
| `…/materials` | `TeachingMaterialList`, `MaterialUpload` (explained as unavailable): metadata, search, edit title, description and visibility, add to or remove from a lesson |
| `…/students` | `EnrolledStudentTable`: search, View student |
| `…/preview` | `CoursePreview`: published version as a student sees it, assessments, no writes |

Every course page sits behind `CourseGate`. The course is shown only if it is one of the tutor's linked courses. Otherwise the page says "This course is not available to you" and makes no content calls. The API re-checks on every call (section 6).

Behaviour that follows the backend rules:

- **Published versions are immutable.** The editor shows "Create draft to edit". That creates a draft *cloned from the published version*, so edits do not start from empty. Only a draft can be changed. Students keep seeing the published version, so nothing is published automatically.
- **Success appears only after the API answers.** A failed save keeps the form open with the server's message.
- **Deletes** always go through a confirmation dialog and are offered only inside a draft. The backend refuses edits to published or archived versions (409), so published content with student progress cannot be deleted by this UI.
- **Edits send only the changed fields.**
- **Preview** hides tutor-only, admin-only, institution-only and unscanned materials, shows the published version only (draft edits never appear), and sends no writes.
- **Drag and drop** is not used. Ordering uses accessible up/down buttons that map to the API's `sequenceNumber`.

## 3. API mapping (§12)

Envelope `{data, meta, error}` under `/api/v1`. All routes need a bearer token. Roles for writes: TUTOR, TEACHER, ACADEMIC_MANAGER, CONTENT_MANAGER, PLATFORM_ADMIN, SUPER_ADMIN, INSTITUTION_ADMIN. In addition, the service checks `isTutorAssignedToCourse` (G1) and, for edits, that the version is not published or archived.

| Feature | Method + route | Request DTO | Response | Validation / errors |
|---|---|---|---|---|
| Course detail | GET `/courses/:courseId` | – | `{courseName,subjectName,educationLevelName,status,shortDescription,difficultyLevel,moduleCount,lessonCount,…}` | Unpublished courses need assignment, otherwise 403 |
| Versions | GET `/courses/:courseId/versions` | – | `[{id,versionNumber,status,publishedAt,createdAt}]` | Tutors see all; others only published |
| Content tree | GET `/courses/:courseId/content?versionId=` | – | `{course,version,modules[{…,lessons[{…,contentBlocks,resources[{resource}]}]}]}` | 403 for unpublished versions unless assigned. Defaults to the published version |
| Create draft | POST `/courses/:courseId/versions` | `{changeSummary?(≤500), cloneFromVersionId?}` | version | 403 if not assigned; clone copies modules, lessons, blocks and links (not transactional) |
| Module create | POST `/courses/:courseId/modules` | `{title(≤255), description?(≤4000), estimatedDurationMinutes?(0–10000), sequenceNumber?, academicUnitId?}` | module | 409 "Published or in-review versions are immutable" |
| Module update / delete / reorder | PATCH `/modules/:id`, DELETE `/modules/:id`, PATCH `/modules/:id/reorder` `{sequenceNumber 1–1000}` | partial module | module / `{deleted:true}` | 409 if the version is not a draft; delete cascades lessons |
| Lesson create | POST `/modules/:moduleId/lessons` | `{title, lessonType (TEXT, VIDEO, DOCUMENT, AUDIO, INTERACTIVE, PRACTICE, MIXED), description?, durationMinutes?(0–1440), isPreview?, isMandatory?, learningObjectives?(≤30), contentBlocks?(≤100)}` | lesson (status DRAFT) | 400 on bad enum |
| Lesson update / delete | PATCH `/lessons/:id`, DELETE `/lessons/:id` | partial lesson | lesson / `{deleted:true}` | 409 on published versions |
| Lesson reorder | PATCH `/lessons/:id/reorder` | `{sequenceNumber}` | lesson | **500, see B3** |
| Own resources | GET `/resources` | – | `[{id,resourceType,title,description,storageKey,externalUrl,mimeType,fileSizeBytes,scanStatus,accessLevel,status,createdAt}]` | Owner only (admins see all); 403 for students |
| Update resource | PATCH `/resources/:id` | `{title?,description?,externalUrl?,accessLevel?}` (scanStatus honoured for admins only) | resource | 403 if not owner; 400 on unsafe URL |
| Attach / detach | POST `/lessons/:id/resources` `{resourceId,displayOrder?,isDownloadable?}`; DELETE `/lessons/:id/resources/:resourceId` | – | link / `{detached:true}` | Blocked for INFECTED/FAILED scans; draft only |
| Create resource | POST `/resources/upload/initiate`, `/resources/upload/complete`, `/resources/external` | file metadata / URL | – | **500, see B1** |
| Course learners | GET `/analytics/tutors/me/courses/:courseId` | – | `{learnerCount,learners[{studentId,…}]}` | Roles as above (G3) |
| Student detail | GET `/analytics/tutors/me/students/:studentId` | – | overview | 403 outside scope |
| Assignments (assessments) | GET `/assignments?courseId=` | – | tutor's own assignments | 403 for students |
| Submit for review | POST `/content/:id/submit-review` | `{contentType, courseVersionId?, notes?}` | review | **500 and strands the version, see B2** |
| Publish / approve | POST `/courses/:id/versions/:vid/publish`, `/content/:id/approve` | – | – | Admin roles only (403 for tutors, as intended) |

Upload validation that exists on the server (and was observed): extension block-list (`.exe` etc. → 400), MIME must match the resource type (400), size limits per type (e.g. PDF 50 MB → 400 above that).

## 4. Missing or broken backend functionality (gap report)

| # | Finding (confirmed on the throwaway DB) | Effect | Smallest safe fix |
|---|---|---|---|
| **B1** | **No material can be created.** `initiateResourceUpload` and `createExternalResource` insert `status: 'ACTIVE'`, but the table's CHECK allows only `DRAFT/READY/ARCHIVED` → 500 for every call. File resources also need `original_file_name` (NOT NULL) which the service and Prisma model do not set. Separately, the "presigned" upload URL points to `https://storage.private.edu-platform.internal` signed with a built-in default secret; no storage service exists in the repo. `complete` marks a file `CLEAN` without any scan | Upload, external links, replace and delete are impossible. The UI says so and creates nothing, so no orphan rows are left | Use a valid status, store the file name, connect a real private bucket (needs approval), make the scan status server-set |
| **B2** | **Submit for review fails and strands the draft.** The service sets the version to `IN_REVIEW`, then inserts a review with decision `PENDING`, which the CHECK (`IN_REVIEW/APPROVED/REJECTED`) rejects → 500. The version stays `IN_REVIEW` with no review record (0 rows). It is then read-only for the tutor | Tutors can edit drafts but no change can reach students. The UI offers no review button and says so | Insert `IN_REVIEW`; do the two writes in one transaction |
| **B3** | **Lesson reorder returns 500.** Lessons have a unique index on (module, sequence number), and the reorder updates rows one at a time, which collides. Module reorder works (no such index) | Lesson order cannot be changed. The control is shown disabled with the reason | Two-phase update or deferrable constraint |
| B4 | No chapter level for tutors | Chapter operations not offered | Product decision |
| B5 | No resource delete or replace operation | Not offered | Add operations |
| B6 | Stored files cannot be downloaded (signed URL host is not real) | "Open link" only for external links | Same fix as B1 |
| B7 | Course detail has no thumbnail, category, assigned tutor name or updated-at; counts only for published versions | Thumbnail is a subject label; "Last updated: Not recorded"; counts are published-version counts | Add fields |
| B8 | No enrolment status, enrolment date, name, photo or level for tutors (see EDU-WEB-008 B3) | Student table shows ID, completion, performance only | Tutor student endpoint |
| B9 | Attaching a resource still pending a scan is accepted (201) | Students are protected only because delivery filters on `CLEAN` | Block PENDING on attach |
| B10 | Nothing prevents several drafts of a course | UI creates at most one | Unique draft per course |

## 5. Security test results

Live probes, then browser tests:

**Enforced correctly**
- A student cannot create modules or list resources (403 "Insufficient role permissions").
- A tutor not linked to a course gets 403 "Only assigned tutors or academic administrators can edit this course." on create-version and create-module. In the browser every tab of an unlinked course shows "not available" and makes no content request, and a direct API write returns 403.
- Published versions are immutable: delete, create and reorder return 409.
- Tutors cannot approve or publish (403). Resource list and update are owner-only. Upload rules reject bad extension, MIME and size.
- Unsafe external URL (`javascript:`) is rejected (400). The preview never shows tutor-only or unscanned materials and writes nothing.

**Gaps found (not fixed; outside this sprint)**
- **G1 (important): the tutor↔course link is self-declared.** `POST /tutors/me/expertise` with any course succeeded for an unverified DRAFT tutor, and the tutor could then create a draft version and inject a module into **another course** (confirmed on the throwaway DB). `assertCanEditCourse` trusts that link. Course edit rights should come from an administrator-approved assignment. This also affects EDU-WEB-008.
- **G2:** `/tutors/me/*` has no role guard (see EDU-WEB-008).
- **B1/B9:** the client can influence scan status at upload completion.

Cross-tutor isolation between two real tutors was not browser-tested (one tutor account exists). It is covered by the unlinked-course tests and API results above.

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit (vitest) | 163/163 (12 new in `tests/course-content.test.ts`: version state, validation, payload and changed-field building, ordering, counts, student-visible materials) |
| Production build | compiled; the six course routes are listed |
| Mocked browser suite | 222/222. 26 new `tutor courses` tests cover: ownership refusal with no calls, details counts and dash on failure, read-only vs draft vs empty vs in-review, validation and conflict messages, only-changed-fields edits, move position, delete confirm/cancel/refused, materials metadata and edit, empty states, students, preview filtering and no writes, role redirects, session expiry, and no overflow at 360/768/1280 on 5 pages |
| `tutor-courses-seeded` (real API) | 7/7 |
| Other real-API specs, re-run on a fresh database | account 9/9, analytics 2/2, tutor 9/9, student 7/7, exam 4/4, real-api 7/7 |
| `.next/static` secret scan | 77 files checked against `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`; 0 hits. No service-role key in browser code |

Notes:
- `tutor-courses-seeded` writes (it creates a draft and edits it). Run it last, on a fresh seeded database. Order: account → analytics → tutor → student → exam → real-api → tutor-courses.
- The tutor test data (course link, assignments) is a disposable-database fixture.
- Upload, replace, delete material, send for review and lesson reorder have **no passing tests** because the server fails them. Only the UI's honest handling of that is tested.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-009-{courses,details,curriculum-readonly,curriculum-draft,materials,students,preview}-{desktop,mobile}.png`. Desktop is 1440 px and mobile is 390 px, with no page-level overflow on mobile.

## 8. Definition of done

- [x] Assigned courses display correctly (search, subject, level and status filters)
- [x] Course details load from real APIs; counts only where supported
- [x] Curriculum hierarchy renders; module and lesson create/edit/delete and module reorder work against the real API
- [x] Cross-tutor access is blocked in the UI and by the API for unlinked courses
- [x] Destructive operations are confirmed and limited to drafts
- [x] Enrolled students display; course preview works without writes
- [x] Loading, empty, error, unauthorised and expired-session states; desktop and mobile layouts; TypeScript, tests and build pass
- [ ] Secure file upload, replace, delete and new materials (B1, B5)
- [ ] Lesson reordering (B3)
- [ ] Chapters (B4)
- [ ] Getting a finished draft to students: send for review (B2) and administrator publication
- [ ] Course edit rights controlled by the platform, not self-declared (G1)
- [ ] Thumbnail, category, assigned tutor, last updated, enrolment status and date (B7, B8)

## 9. Recommendation and next sprint

A backend sprint should precede EDU-WEB-010. It should cover: the resource status and file-name defect with a real private bucket (needs your approval) (B1); the review insert and transaction (B2); the lesson reorder (B3); admin-approved tutor↔course assignment and a role guard on `/tutors/me/*` (G1, G2). All of these are code fixes; none needs a migration except where you choose to approve one.

Next sprint: **EDU-WEB-010 — Tutor Assignment Review, Evaluation & Student Feedback**. Its APIs (`evaluate`, `return`) exist and passed role checks in earlier probes.
