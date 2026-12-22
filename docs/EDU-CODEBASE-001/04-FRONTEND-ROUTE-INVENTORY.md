# 04 — Frontend Route Inventory (`apps/web`)

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  
**Total Next.js `page.tsx` Routes:** **177**

---

## 1. Public, Auth & Root Routes

| Route URL | Source File (`apps/web/src/app/...`) | Key Components / APIs | Auth / Role | Status |
|---|---|---|---|---|
| `/` | `(public)/page.tsx` | `PublicLayout`, `@public/*` marketing sections | Public | **IMPLEMENTED — NOT VERIFIED** |
| `/about`, `/contact` | `(public)/about/page.tsx`, `contact/page.tsx` | `AboutPage`, `ContactPage`, WhatsApp link | Public | **IMPLEMENTED & VERIFIED** (Playwright mocked specs) |
| `/courses`, `/courses/[courseId]` | `(public)/courses/page.tsx`, `[courseId]/page.tsx` | `PublicCourseCatalogue`, `PublicCourseDetails` | Public | **IMPLEMENTED & VERIFIED** |
| `/tutors`, `/tutors/[slug]` | `(public)/tutors/page.tsx`, `[slug]/page.tsx` | `PublicTutorDirectory`, `PublicTutorProfile`, `/discovery/tutors` | Public | **IMPLEMENTED & VERIFIED** |
| `/verify-certificate/[certificateNumber]` | `(public)/verify-certificate/[certificateNumber]/page.tsx` | `GET /certificates/verify/:number` | Public | **IMPLEMENTED & VERIFIED** |
| `/login`, `/admin/login` | `(public)/login/page.tsx`, `admin/login/page.tsx` | `LoginForm`, `AdminLogin`, `POST /identity/login` | Public | **IMPLEMENTED & VERIFIED** |
| `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | `(public)/register/page.tsx`, `verify-email/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx` | `RegisterForm`, `POST /identity/register`, `/identity/verify/*`, `/identity/password/*` | Public | **IMPLEMENTED & VERIFIED** |
| `/privacy`, `/terms` | `(public)/privacy/page.tsx`, `terms/page.tsx` | `<Unavailable title={t('legal.notPublished')} />` | Public | **PLACEHOLDER** |
| `/no-portal` | `no-portal/page.tsx` | Fallback for authenticated users without web portal role | Authenticated | **IMPLEMENTED — NOT VERIFIED** |
| `/dashboard`, `/dashboard/my-courses`, `/dashboard/courses/[courseId]/learn` | `dashboard/**/*.tsx` | Server `redirect()` to `/student/*` | Redirect | **IMPLEMENTED — NOT VERIFIED** |

---

## 2. Student Portal (`/student/*` — Guarded by `PortalGuard portal="student"`, Role: `STUDENT`)

| Route Group | Routes | Source Directory | Key Components / APIs | Status |
|---|---|---|---|---|
| **Dashboard** | `/student/dashboard` | `student/dashboard/page.tsx` | `StudentComposition`, `AcademicProgressCard`, `EnrolledCoursesCard`, `UpcomingClassesCard`, `AssignmentsExamsCard`, `RecentActivityCard`, `AttendanceSummaryCard` | **IMPLEMENTED & VERIFIED** |
| **Courses & Learning** | `/student/courses`, `/[courseId]`, `/curriculum`, `/learn`, `/materials`, `/student/learning/[contentId]` | `student/courses/**`, `student/learning/**` | `CourseCard`, `CourseGate`, `CurriculumTree`, `LessonPlayer`, `MaterialRow` | **IMPLEMENTED & VERIFIED** |
| **Explore** | `/student/explore`, `/student/explore/[courseId]` | `student/explore/**` | `DiscoveryCatalogue`, enrolment actions | **IMPLEMENTED & VERIFIED** |
| **Assignments & Submissions** | `/student/assignments`, `/[assignmentId]`, `/submit`, `/student/submissions`, `/[submissionId]` | `student/assignments/**`, `student/submissions/**` | `SubmissionForm`, `TutorFeedback` | **IMPLEMENTED & VERIFIED** |
| **Examinations** | `/student/examinations`, `/[examId]`, `/instructions`, `/attempt`, `/results`, `/results/[attemptId]` | `student/examinations/**` | `ExamPlayer` (fullscreen focused mode, `useCountdown`, `useAnswerSaver`) | **IMPLEMENTED & VERIFIED** |
| **Classes & Live Classes** | `/student/classes`, `/book`, `/[id]`, `/student/live-classes` | `student/classes/**`, `student/live-classes/page.tsx` | `BookClass audience="student"`, `LiveClassesHub audience="student"` | **IMPLEMENTED & VERIFIED** |
| **Analytics & Records** | `/student/analytics` (+ `/academic-performance`, `/attendance`, `/course-progress`, `/reports`), `/student/certificates`, `/[certificateId]`, `/student/achievements` | `student/analytics/**`, `certificates/**`, `achievements/**` | Report cards, attendance summary, certificate PDF download | **IMPLEMENTED & VERIFIED** |
| **Comms & Account** | `/student/messages`, `/notifications`, `/profile`, `/profile/edit`, `/settings` (+ `/notifications`, `/preferences`, `/security`) | `student/messages/**`, `notifications/**`, `profile/**`, `settings/**` | Inbox, notification center, profile editor | **IMPLEMENTED & VERIFIED** |
| **Catch-all** | `/student/[section]` | `student/[section]/page.tsx` | Empty `sections` map → always calls `notFound()` | **DEAD ROUTE** |

---

## 3. Tutor Portal (`/tutor/*` — Guarded by `PortalGuard portal="tutor"`, Role: `TUTOR`)

| Route Group | Routes | Source Directory | Key Components / APIs | Status |
|---|---|---|---|---|
| **Dashboard** | `/tutor/dashboard` | `tutor/dashboard/page.tsx` | `TutorWelcome`, `TutorStatistics`, `TutorSchedulePreview`, `TutorCoursePreview` | **IMPLEMENTED & VERIFIED** |
| **Courses** | `/tutor/courses`, `/new`, `/[courseId]`, `/curriculum`, `/materials`, `/preview`, `/students` | `tutor/courses/**` | `TutorCourseBuilder`, `AiAssistant` (`/tutors/me/course-ai/generate/:kind`), `apiUploadBinary` | **IMPLEMENTED & VERIFIED** |
| **Assignments & Evaluation** | `/tutor/assignments`, `/new`, `/[assignmentId]`, `/pending`, `/tutor/submissions/[submissionId]`, `/evaluate`, `/tutor/evaluations`, `/[evaluationId]` | `tutor/assignments/**`, `submissions/**`, `evaluations/**` | `TutorAssignmentWizard`, `TutorAssignmentsDashboard`, `TutorEvaluationDashboard` | **IMPLEMENTED & VERIFIED** |
| **Classes & Availability** | `/tutor/classes`, `/create`, `/upcoming`, `/history`, `/calendar`, `/[classId]`, `/manage`, `/tutor/availability`, `/tutor/live-classes` | `tutor/classes/**`, `tutor/availability/page.tsx`, `tutor/live-classes/page.tsx` | `BookClass audience="tutor"`, `SlotPicker`, `LiveClassesHub` (external link) | **IMPLEMENTED & VERIFIED** |
| **Students & Performance** | `/tutor/students`, `/[studentId]` (+ `/activity`, `/assignments`, `/attendance`, `/examinations`, `/progress`), `/tutor/performance` (+ `/courses`, `/trends`) | `tutor/students/**`, `tutor/performance/**` | `TutorStudentRoster`, student detail tabs | **IMPLEMENTED & VERIFIED** |
| **Reviews, Comms & Account** | `/tutor/reviews`, `/[reviewId]`, `/messages`, `/notifications`, `/profile`, `/profile/edit`, `/settings/*`, `/tutor/[section]` (`progress`, `reviews`, `settings`) | `tutor/reviews/**`, `messages/**`, `notifications/**`, `profile/**`, `settings/**`, `[section]/page.tsx` | Profile, settings, review management | **IMPLEMENTED & VERIFIED** |
| **Earnings** | `/tutor/earnings` (via `tutor/[section]/page.tsx`) | `tutor/[section]/page.tsx` | `<ComingSoon>` ("Payments have not been built") | **PLACEHOLDER** |
| **Tutor Learn Mode** | `/tutor/learn` (redirects to `/explore`), `/explore`, `/courses`, `/classes`, `/assignments`, `/exams`, `/progress`, `/certificates` | `tutor/learn/**` | Reuses student learning components | **IMPLEMENTED & VERIFIED** |

---

## 4. Parent Portal (`/parent/*` — Guarded by `PortalGuard portal="parent"`, Role: `PARENT`)

| Route | Source File | Key Components / APIs | Status |
|---|---|---|---|
| `/parent/dashboard` | `parent/dashboard/page.tsx` | Radial `Panels` (`Progress`, `Info`, `Notifications`, `Attendance`, `Fees`, `Messages`), `LazyWhenVisible` `ChildDetails`, `GET /parent/dashboard?sections=...` | **IMPLEMENTED & VERIFIED** |
| `/parent/children` | `parent/children/page.tsx` | `ParentFamilyDashboard` (linking, invitations, consents) | **IMPLEMENTED & VERIFIED** |
| `/parent/progress` | `parent/progress/page.tsx` | `ParentMonitoringDashboard` | **IMPLEMENTED & VERIFIED** |
| `/parent/assignments`, `/parent/live-classes`, `/parent/reports`, `/parent/notifications`, `/parent/settings` | `parent/*` | `ParentAssignmentsPage`, `ParentClassesPage`, `ParentReportCardsPage`, `NotificationCenter`, `ProfileSection` | **IMPLEMENTED & VERIFIED** |
| `/parent/examinations` | `parent/[section]/page.tsx` | `<Unavailable title="Children’s examinations are not connected yet" />` | **PLACEHOLDER** |

---

## 5. Admin Portal (`/admin/*` — Guarded by `PortalGuard portal="admin"` + RBAC `/authorization/me`)

| Route Group | Routes | Source Directory | Status |
|---|---|---|---|
| **Dashboard** | `/admin/dashboard` | `admin/dashboard/page.tsx` | **IMPLEMENTED & VERIFIED** |
| **Users & Roles** | `/admin/users` (via `[section]`), `/admin/tutors`, `/tutors/[tutorId]`, `/admin/students`, `/students/[studentId]`, `/admin/parents`, `/parents/[id]` | `admin/tutors/**`, `students/**`, `parents/**`, `[section]/page.tsx` | **IMPLEMENTED & VERIFIED** |
| **Academics & Content** | `/admin/academic-management`, `/admin/content` (via `[section]`), `/admin/courses`, `/courses/new`, `/[courseId]`, `/edit`, `/preview`, `/admin/enrolments`, `/admin/certificates` | `admin/courses/**`, `enrolments/**`, `certificates/**`, `[section]/page.tsx` | **IMPLEMENTED & VERIFIED** |
| **Classes, Attendance & Assessments** | `/admin/classes` (+ `/new`, `/[id]`, `/edit`), `/admin/live-classes`, `/admin/attendance` (via `[section]`), `/admin/assignments` (+ `/[id]`, `/submissions`, `/[submissionId]`), `/admin/examinations` (+ `/new`, `/[id]`, `/edit`, `/attempts`, `/monitoring`, `/results`) | `admin/classes/**`, `live-classes/**`, `assignments/**`, `examinations/**`, `[section]/page.tsx` | **IMPLEMENTED & VERIFIED** |
| **Reporting & Comms** | `/admin/academic-reports` (+ `/at-risk-students`, `/courses`, `/students`, `/students/[studentId]`, `/tutors`), `/admin/performance`, `/admin/communication`, `/admin/communications/*` | `admin/academic-reports/**`, `performance/**`, `communication/**`, `communications/**` | **IMPLEMENTED & VERIFIED** |
| **Settings** | `/admin/settings` (+ `/academic`, `/administrators`, `/audit-logs`, `/roles`, `/roles/[roleId]`, `/security`) | `admin/settings/**` | **IMPLEMENTED & VERIFIED** |
| **Reports (Analytics)** | `/admin/reports` (via `admin/[section]/page.tsx`) | Manual `institutionId` input → `@admin/analytics/AdminAnalyticsDashboard` | **PARTIALLY IMPLEMENTED** |
| **Institutions / Support** | `/admin/institutions`, `/admin/support` (via `admin/[section]/page.tsx`) | `<Unavailable>` / `<ComingSoon>` | **PLACEHOLDER** |
