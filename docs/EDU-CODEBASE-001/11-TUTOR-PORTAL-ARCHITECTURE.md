# 11 — Tutor Portal Architecture

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Tutor Portal Feature Tree (Actual Implementation)

- **Dashboard (`/tutor/dashboard`):** `TutorWelcome`, `TutorStatistics`, `TutorSchedulePreview`, `TutorCoursePreview` → `GET /api/v1/tutors/me/dashboard`, `/tutors/me/courses`, `/tutors/me/profile` — **IMPLEMENTED & VERIFIED**
- **Profile & Verification (`/tutor/profile`, `/profile/edit`, `/settings/*`):** `TutorsController`, `AdminTutorsController` — **IMPLEMENTED & VERIFIED**
- **My Courses (`/tutor/courses`, `/new`, `/[courseId]/*`):**
  - `/tutor/courses/new` (`TutorCourseBuilder` in `apps/web/src/components/tutor/course/builder.tsx`): 7-step builder gated on `hasExpertise` (`/tutors/me/courses/options`), `AiAssistant` (`POST /tutors/me/course-ai/generate/:kind` with `AbortController`), draft save (`POST /tutors/me/courses`), and admin submission (`POST /tutors/me/courses/:id/submit`) — **IMPLEMENTED & VERIFIED**
- **My Students (`/tutor/students`, `/[studentId]/*`):** `TutorStudentRoster` + activity, assignments, attendance, examinations, and progress sub-tabs (`TutorWorkspaceController`) — **IMPLEMENTED & VERIFIED**
- **Assignments (`/tutor/assignments`, `/new`, `/[assignmentId]`, `/pending`, `/submissions/[submissionId]/evaluate`, `/evaluations`):**
  - `/tutor/assignments/new` (`TutorAssignmentWizard` in `apps/web/src/components/tutor/assignments/wizard.tsx`): 5-step wizard (`COURSE` vs `STANDALONE`, though `canNext` currently requires `assignmentMode === 'COURSE' && allCourses.length > 0`), debounced eligible-student search (`/tutors/me/assignments/eligible-students`), `POST /assignments`, `POST /assignments/:id/publish` — **IMPLEMENTED & VERIFIED**
- **Examinations (`/tutor/learn/exams` for tutor-as-learner; exam authoring via `AssessmentsController`):** Tutor exam creation UI is not a dedicated `/tutor/examinations/new` route in `apps/web` — **PARTIALLY IMPLEMENTED** (backend `AssessmentsController` exists; admin has `/admin/examinations/*`)
- **Live Classes & Availability (`/tutor/classes`, `/create`, `/upcoming`, `/history`, `/calendar`, `/availability`, `/live-classes`):**
  - `/tutor/classes/create` (`BookClass audience="tutor"` in `apps/web/src/components/classes/book.tsx`): `PRIVATE` vs `GROUP`, `ONLINE` vs `OFFLINE` (venue fields), `SlotPicker`, `POST /tutors/me/classes` — **IMPLEMENTED & VERIFIED**
  - `/tutor/live-classes` (`LiveClassesHub audience="tutor"`): External meeting link only (no built-in WebRTC) — **PARTIALLY IMPLEMENTED**
- **Student Performance (`/tutor/performance`, `/courses`, `/trends`):** **IMPLEMENTED & VERIFIED**
- **Reviews & Ratings (`/tutor/reviews`, `/[reviewId]`):** **IMPLEMENTED & VERIFIED**
- **Earnings & Payments (`/tutor/earnings`):** Renders `<ComingSoon>` ("Payments have not been built") — **PLACEHOLDER**
- **Messages & Notifications (`/tutor/messages`, `/notifications`):** **IMPLEMENTED & VERIFIED**
- **Tutor Learn Mode (`/tutor/learn/*`):** Reuses Student learning components — **IMPLEMENTED & VERIFIED**

---

## 2. Shared Dependencies Across `/tutor/assignments/new`, `/tutor/classes/create`, `/tutor/courses/new`

- All three sit under `apps/web/src/app/tutor/layout.tsx` (`PortalGuard portal="tutor"`, `PortalShell`).
- All three depend on `TutorProfile` + `TutorSubjectExpertise` / assigned courses; `/tutor/courses/new` explicitly blocks progression if `hasExpertise === false`.
- All three use `api()` from `src/lib/api.ts` and TanStack React Query for options fetching and mutations.
- **Minor Memory Gap:** `apps/web/src/components/tutor/course/materials.tsx` uses `abortRef.current` for XHR binary upload (`apiUploadBinary`) without a `useEffect` unmount abort cleanup (unlike `AiAssistant` in `ai/assistant.tsx`).
