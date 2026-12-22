# 12 — Student Portal Architecture

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Student Portal Capabilities & Status

| Feature Area | Frontend Routes (`apps/web/src/app/student/...`) | Backend Controllers / Modules | Status |
|---|---|---|---|
| **Registration & Login** | `(public)/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password` | `IdentityController`, `VerificationController`, `PasswordRecoveryController` | **IMPLEMENTED & VERIFIED** |
| **Dashboard** | `/student/dashboard` (`StudentComposition`, `AcademicProgressCard`, `EnrolledCoursesCard`, `UpcomingClassesCard`, `AssignmentsExamsCard`, `RecentActivityCard`, `AttendanceSummaryCard`) | `StudentsController`, `StudyPlannerController`, `LearningAnalyticsController`, `AttendanceController`, `ClassesController` | **IMPLEMENTED & VERIFIED** |
| **Course Discovery & Enrolment** | `/student/explore`, `/student/explore/[courseId]` | `AcademicController`, `EnrolmentController` | **IMPLEMENTED & VERIFIED** |
| **Courses, Curriculum & Learning** | `/student/courses`, `/[courseId]`, `/curriculum`, `/learn`, `/materials`, `/student/learning/[contentId]` | `LearningDeliveryController`, `LearningContentController` | **IMPLEMENTED & VERIFIED** |
| **Assignments & Submissions** | `/student/assignments`, `/[assignmentId]`, `/submit`, `/student/submissions`, `/[submissionId]` | `AssignmentsController` | **IMPLEMENTED & VERIFIED** |
| **Examinations & Results** | `/student/examinations`, `/[examId]`, `/instructions`, `/attempt` (`ExamPlayer` fullscreen), `/results`, `/results/[attemptId]` | `AssessmentsController` | **IMPLEMENTED & VERIFIED** |
| **Classes & Live Classes** | `/student/classes`, `/book`, `/[id]`, `/student/live-classes` | `StudentClassesController` (external meeting link only) | **PARTIALLY IMPLEMENTED** (no built-in WebRTC) |
| **Attendance & Analytics** | `/student/analytics` (+ `/academic-performance`, `/attendance`, `/course-progress`, `/reports`), `/certificates`, `/achievements` | `StudentAttendanceController`, `LearningAnalyticsController`, `StudentCertificatesController` | **IMPLEMENTED & VERIFIED** |
| **Messages, Notifications & Profile** | `/student/messages`, `/notifications`, `/profile`, `/profile/edit`, `/settings/*` | `StudentTutorEnquiriesController`, `StudentNotificationsController`, `UsersController`, `StudentsController` | **IMPLEMENTED & VERIFIED** |
| **Dynamic Catch-all** | `/student/[section]` (`student/[section]/page.tsx`) | Empty `sections` map → always calls `notFound()` | **DEAD ROUTE** |

---

## 2. Student Data Isolation Assessment

- All `/api/v1/students/me/*` endpoints derive `studentId` from `user.userId` in the validated JWT (no `studentId` route parameter accepted).
- `AssessmentsService` enforces `attempt.studentId === actor.userId` and strips answer keys/explanations until `resultStatus === 'PUBLISHED'` and `now > exam.endAt`.
- **Note:** Several `/students/me/*` controllers omit `@Roles('STUDENT')` (relying on `JwtAuthGuard` + `user.userId` scoping), which prevents cross-student IDOR but allows other authenticated roles to call student self-service routes.


---

## 3. Ask My Tutor (EDU-STUDENT-ASK-TUTOR-001)

### Purpose
A student who is stuck while studying can ask the tutor who teaches them, by typing or by dictating, and follow the answer from the platform. Tutors answer from a "Student Queries" inbox.

### Who may ask whom
A student may ask a tutor only when all of these hold now (checked on every request, not only when the form is opened): the student has an active enrolment in the course, the tutor is assigned to that course, the tutor is approved with an active account, and student and tutor belong to the same institution (the same rule as `findAssignedTutors`, in `ask-tutor/student-tutor-access.ts`). A tutor sees only questions addressed to them for students they currently teach. The older tutor-enquiry endpoint now uses the same rule. When a relationship ends the student can still read the history but cannot send; the tutor no longer sees the question.

### Student workflow
1. Open **Ask My Tutor** (My Questions page, or the button on a lesson, which preselects the course and chapter).
2. Choose a subject, then a tutor from that subject's authorized tutors, then optionally a chapter and topic.
3. Type the question, or switch to **Voice**, pick the language and record. Dictated words appear in the same text box and can be edited. The student must tick "I have read this text" before sending; editing the text clears the tick.
4. Optionally attach up to 3 files (PDF, JPG, PNG, WebP, 10 MB each).
5. Send. The tutor is notified once. The student follows the status and replies under **My Questions**, and is notified when the tutor replies.

### Tutor workflow
**Student Queries** lists questions with status tabs (with counts), subject and student filters and pages. A tutor opens a question to read it with its chapter context and attachments, replies with text and attachments, marks it resolved, or reopens it.

### Transcript record
Stored on `tutor_enquiries` (migration `0039_student_ask_tutor_context.sql`) with the usual conversation tables: student, subject, tutor, course, chapter (`module_id`), topic (`lesson_id`), question text, `input_method` (`TEXT` or `VOICE`), `input_language` (the language the student chose for dictation), timestamps, and attachment references. The text is kept exactly as sent: no translation, no rewriting.

### Statuses
Derived, not stored separately: **NEW** (nobody has opened or answered it), **IN_PROGRESS** (the tutor opened or replied, or the student followed up), **RESPONDED** (the tutor replied and the student has not yet), **RESOLVED** (closed by either side; a follow-up reopens it).

### Notifications
Through the existing `NotificationsService`, category `TUTOR`, source `ASK_MY_TUTOR`. Idempotency keys: `ask-tutor:new:{id}`, `ask-tutor:msg:{messageId}`, `ask-tutor:resolved:{id}:{ts}`, so a retry cannot notify twice. A repeated identical reply within 30 seconds is dropped. Every write is also recorded in `audit_logs`.

### Voice provider and audio retention
Voice uses the **browser's built-in speech recognition** (Web Speech API). Nothing is sent to our servers except the text the student confirms; no audio is recorded, uploaded or stored by this platform, so there is nothing to expire. The browser vendor's speech service may process the audio. A notice says so before first use in a session and tells students under 18 to ask a parent or teacher. Dictation stops by itself after 3 minutes and the microphone is released on stop, pause, error and when the page is left. Browsers without the feature (for example Firefox) are told to type. No transcription provider is configured on the server and none is simulated.

### Attachments
Private Supabase Storage bucket `student-tutor-queries` (env `QUERY_STORAGE_BUCKET`). Files go straight from the browser to a short-lived signed upload address; the API then checks the object exists, its size, its type and its file signature before accepting the reference, and deletes objects that fail. Downloads use short-lived signed addresses issued only to the two people in the conversation. Storage paths are never returned to the browser. "CLEAN" on an attachment means verified, **not** malware-scanned.

### API
Student, `api/v1/students/me/ask-tutor` (role STUDENT): `GET options`, `GET chapters`, `POST attachments`, `GET attachments/:id/download`, `POST|GET questions`, `GET questions/:id`, `POST questions/:id/messages`, `POST questions/:id/resolve`.
Tutor, `api/v1/tutors/me/student-queries` (role TUTOR/TEACHER): `GET`, `GET :id`, `POST :id/messages`, `POST :id/resolve`, `POST :id/reopen`, `POST attachments`, `GET attachments/:id/download`.
Limits: question 2000 characters, reply 4000, 50 questions a student a day, per-route rate limits. Lists are paged (10 a page) and use aggregated queries, not one query per row.

### Known limits
- No parent-consent flow for minors (owner decision needed).
- The stored language is the dictation language the student selected, not a detected language.
- Orphaned uploads (uploaded but never sent) are not cleaned automatically.
- The bucket must be created by the owner before attachments work; until then text questions still work and attachments report as unavailable.
