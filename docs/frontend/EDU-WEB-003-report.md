# EDU-WEB-003: Student Courses, Course Details and Learning Navigation

Date: 11 December 2026

## Status

**Not complete.** The pages are built and work against the real API, but two acceptance criteria fail because of the backend:

- **"Authorized learning materials open" is not met for uploaded files.** No file storage is connected. Download links point to `storage.private.edu-platform.internal`, a placeholder address. External links open.
- **"Unauthorized course access is blocked" is only partly met.** Course, curriculum and lesson access is refused correctly. A learning resource can still be fetched by ID without enrolment (defect 1).

EDU-WEB-002 also remains open (examination list exposes student IDs; assignment submission returns 500). Neither affects course pages.

## Backend defects

All were confirmed against the running API on a throwaway database, except where noted.

| # | Defect | Effect | Proposed fix |
| --- | --- | --- | --- |
| 1 | `GET /resources/{id}` does not check enrolment for `ENROLLED` resources | Any signed-in user with a resource ID gets its details and a signed download link | Require enrolment in a course whose lesson links the resource |
| 2 | `TUTOR_ONLY` resources are sent to students by the lesson, lesson resources and course content endpoints | Staff material such as answer keys is readable by students. The web app hides it, which is **not** protection | Filter by `accessLevel` on the server |
| 3 | Student responses include `storageKey` and the owner's user ID | Internal storage paths are disclosed | Remove both from student responses |
| 4 | No object storage is connected | Uploaded PDF, Word, PowerPoint, image and video files cannot be opened | Connect private storage and set `PRIVATE_STORAGE_BASE_URL` with real signing |
| 5 | Course institution is always `null` ([repository](../../services/api/src/modules/learning-content/learning-content.repository.ts#L150)) (from reading the code) | The cross-institution access check never applies | Return the course's institution |

Fix defects 1 and 2 before any real course material is uploaded.

## What was built

| Route | Content |
| --- | --- |
| `/student/courses` | Cards, search by course or subject, filters (All, In Progress, Completed, Not Started), sorting (recently accessed, name, progress) |
| `/student/courses/[courseId]` | Overview, progress, actions, curriculum, this course's assignments |
| `/student/courses/[courseId]/curriculum` | Collapsible modules and lessons with completion status, resource counts, practice markers |
| `/student/courses/[courseId]/materials` | Resources by module with type and size; each opens with a freshly requested link |
| `/student/learning/[contentId]` | Lesson content, video, materials, breadcrumb, previous and next, back to curriculum, Mark Complete |

The published course structure is **Module → Lesson**. There are no chapters, so none are shown. `contentId` is a lesson ID. The old `?learn=1` player view in `apps/web` was replaced by the lesson route.

### Rules applied

- A course is Completed when the API says so or every required lesson is done. It is In Progress when started, otherwise Not Started.
- Courses never opened show "Not opened yet" and sort after opened ones.
- Opening a lesson records it as started. Only Mark Complete, accepted by the API, completes it.
- A video lesson needs 80% of its length watched. The player reports only real playback; skipping ahead counts for nothing. Videos on other sites cannot be tracked.

### Files

All changes are in `apps/web/`. No backend, schema or migration changes.

- New: `src/lib/course.ts`; `src/components/course/` (`CourseCard`, `CourseGate`, `ContinueButton`, `CurriculumTree`, `MaterialRow`, `LessonVideo`); the courses, curriculum, materials and learning pages; `tests/course.test.ts`
- Changed: course details page, `EnrolledCourses` (dashboard now uses the same card), `hooks/student.ts`, `lib/student.ts`, `portal-shell.tsx`, `[section]/page.tsx`, `e2e/mocked.spec.ts`, `e2e/student-seeded.spec.ts`

## API mapping

All paths start with `/api/v1`. "Enrolled" means a signed-in user with an `ACTIVE`, `IN_PROGRESS`, `ENROLLED` or `COMPLETED` enrolment, or a course whose access rule is public. IDs are UUIDs.

| Feature | Method and endpoint | Parameters | Response used | Access |
| --- | --- | --- | --- | --- |
| Enrolled courses and progress | `GET /learning/courses` | none | list: `courseId`, `courseName`, `totalRequiredLessons`, `completedLessons`, `progressPercentage`, `courseStatus`, `lastAccessedAt` | Signed in; own records |
| Enrolment status | `GET /enrolments/me/courses` | none | list: `courseId`, `status`, `createdAt` | Signed in; own records |
| Subject, level, duration | `GET /courses/{courseId}` | path ID | `subjectName`, `educationLevelName`, `estimatedHours` | Public |
| Course details | `GET /learning/courses/{courseId}` | path ID | `course`, `progress`, `modules[].lessons[].progress` | Enrolled |
| Curriculum | `GET /learning/courses/{courseId}/outline` | path ID | `course`, `modules[].lessons[]` | Enrolled |
| Material list | `GET /courses/{courseId}/content` | path ID | `modules[].lessons[].resources[]` | Public route; returns resources only to enrolled users |
| Open a material | `GET /learning/lessons/{lessonId}/resources` | path ID | `resourceId`, `signedUrl`, `expiresAt`, `resource.externalUrl` | Enrolled; access is logged |
| Lesson | `GET /learning/lessons/{lessonId}` | path ID | `lesson`, `courseId`, `contentBlocks`, `resources`, `progress` | Enrolled |
| Resume | `GET /learning/courses/{courseId}/continue` | path ID | `resumeLesson.id` | Enrolled |
| Start lesson | `POST /learning/lessons/{lessonId}/start` | `deviceId?` | not read | Enrolled |
| Watched time | `POST /learning/lessons/{lessonId}/heartbeat` | `eventId`, `occurredAt`, `deltaWatchedSeconds`, `videoPositionSeconds` | not read | Enrolled |
| Complete lesson | `POST /learning/lessons/{lessonId}/complete` | `eventId`, `occurredAt`, `confirmedCompletion` | success or reason | Enrolled; lesson must be started |
| Course assignments | `GET /students/me/assignments` | none; filtered by `courseId` in the browser | `title`, `dueAt`, `latestSubmission` | Signed in; own records |

`GET /learning/progress/courses/{courseId}` is also called before the material list. The content route treats an expired token as signed out; this call renews the token first.

### Error handling

| Response | What the student sees |
| --- | --- |
| 401 | The session is renewed once; if that fails, the login page |
| 403 | "You don't have access to this course" (or lesson), with a link to My Courses |
| 404, or 400 for a malformed ID | "This course is no longer available", with a link to My Courses |
| 5xx or network failure | One automatic retry for page data, then "Try again" |
| Refused completion or resume | The API's message beside the button |

## Missing backend APIs

| Item | What the page shows |
| --- | --- |
| Tutor name per course (so no search by tutor) | "Not available" |
| Course image or thumbnail | A neutral icon |
| Chapters in published course content | Modules and lessons only |
| Per-lesson locking or prerequisites | All lessons in an accessible course are open |
| Assessments linked to lessons | A marker for `PRACTICE` and `INTERACTIVE` lessons only |
| One request listing a course's materials without storage details | The course content endpoint is used |

## Security results

| Attempt | Result |
| --- | --- |
| Open another student's course, outline, resume point or progress | 403 |
| Open or start a lesson in a course not enrolled in | 403 |
| Open those pages by typing the URL | Access message; no course data shown |
| Read a course outline without signing in, or as a tutor | Refused |
| Read another student's lesson as a parent | Refused |
| Read lesson content or resources through the public content route when not enrolled | Not returned |
| Receive a file that has not passed scanning | Not returned |
| Fetch a resource by ID without enrolment | **Returned (defect 1)** |
| Receive tutor-only resources as a student | **Returned (defect 2)** |
| Receive storage keys as a student | **Returned (defect 3)** |

The web app opens only `http` and `https` links and sends no student ID in any request. No secret patterns were found in the browser bundle.

## Test results

| Check | Result |
| --- | --- |
| TypeScript | Pass |
| Unit tests | 49 of 49 |
| Production build | Pass |
| Browser tests, mocked and real API | 68 of 68. One 500 logged: the known first dashboard call (EDU-WEB-002 defect 3). |
| Browser tests, seeded student and course data | 6 of 6 |
| Course access and completion checks against the API | 25 of 30. The five failures are defects 1 to 3. |
| Student isolation checks from EDU-WEB-002 | 57 of 58. The failure is the open examination list defect. |

### Test limits

- All of this used a throwaway local PostgreSQL 17.12, not Supabase. Migration 0029 was applied to it; its header records that 0029 is already applied to Supabase.
- Materials: the API issued real links, but the destinations were stubbed. No real file was downloaded.
- Video: watched-time reporting was tested in the browser with simulated playback, and the 80% rule against the API. No real video file was played.
- The seeding and access check scripts are in a temporary folder and not in the repository, so the seeded tests cannot be rerun from the repository alone.

## Screenshots

| Page | Desktop | Mobile |
| --- | --- | --- |
| My Courses | [view](screenshots/edu-web-003-courses-desktop.png) | [view](screenshots/edu-web-003-courses-mobile.png) |
| Course details | [view](screenshots/edu-web-003-course-details-desktop.png) | [view](screenshots/edu-web-003-course-details-mobile.png) |
| Curriculum | [view](screenshots/edu-web-003-curriculum-desktop.png) | [view](screenshots/edu-web-003-curriculum-mobile.png) |
| Materials | [view](screenshots/edu-web-003-materials-desktop.png) | [view](screenshots/edu-web-003-materials-mobile.png) |
| Lesson | [view](screenshots/edu-web-003-lesson-desktop.png) | [view](screenshots/edu-web-003-lesson-mobile.png) |

On tall desktop captures the sidebar stops partway down because the screenshot covers the full page. Earlier sprint screenshots were regenerated by the test runs and now show the current course card.

## Next

EDU-WEB-004 (assignments and submissions) cannot work until the open backend items are fixed: assignment submission returns 500, and file upload needs the storage in defect 4. A backend sprint should come first:

1. Resource access control (defects 1 to 3).
2. Private file storage (defect 4).
3. Assignment submission foreign key (migration 0030, needs approval).
4. Examination list student IDs and the first-call dashboard error.
