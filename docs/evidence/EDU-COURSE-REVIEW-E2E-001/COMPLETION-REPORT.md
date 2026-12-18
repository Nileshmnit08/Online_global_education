# EDU-COURSE-REVIEW-E2E-001 — Functional Audit & Evidence Report

**Modules:** Student Learn + Tutor Learn  
**Audit Scope:** Completed Course Actions (`Review Course`, `Review Lessons`, `View Course Progress`, `View Certificate`)  
**Branch:** `main` (`e646ff7`, audit-only — no application code modified)

---

## 1. Executive Summary & Action Audit Matrix

| Action | Student Learn Status | Tutor Learn Status | Route / API | Findings |
|---|---|---|---|---|
| **1. Review Course** | **PASS** (code/API) | **PASS** (code/API) | `CourseCard` → `ContinueButton` (`GET /learning/courses/:courseId/continue`) & `/student/courses/:id` \| `/tutor/learn/courses/:id` (`GET /learning/courses/:courseId`) | Works on both portals; when `allCompleted` is true, `ContinueButton` displays the 3 completion actions, while the card title opens the course overview. |
| **2. Review Lessons** | **PASS** (code/API) | **PASS** (code/API) | `ContinueButton` → `/student/learning/:lessonId` \| `/tutor/learn/courses/:courseId/lessons/:lessonId` (`GET /learning/lessons/:id`, `GET /learning/courses/:id/outline`) | Both portals share `<LessonPlayer />` and preserve completion state on revisit. |
| **3. View Course Progress** | **FAIL** (missing course filter) | **FAIL** (missing course filter) | `ContinueButton` → `/student/analytics` \| `/tutor/learn/progress` | Navigates to overall analytics without `?courseId=...`, and `AnalyticsProvider` does not initialize `filters.courseId` from URL search params. |
| **4. View Certificate** | **PASS** (code/API) | **FAIL** (hardcoded `/student/certificates/:id` redirect) | `CertificatesPage` (`GET /students/me/certificates`) → `/student/certificates/:id` (`GET /students/me/certificates/:id`) | `student/certificates/page.tsx:28` hardcodes `/student/certificates/${c.id}` and `/tutor/learn/certificates/[certificateId]` does not exist, so a Tutor clicking **View** on an issued certificate is redirected to `/tutor/dashboard` by `PortalGuard("student")`. |

---

## 2. Backend & Security Audit
- **Course Overview & Outline (`LearningDeliveryController`):**
  - `GET /api/v1/learning/courses/:courseId`, `GET /api/v1/learning/courses/:courseId/outline`, `GET /api/v1/learning/courses/:courseId/continue`, and `GET /api/v1/learning/lessons/:lessonId` derive identity strictly from `@CurrentUser().userId` and verify active enrolment + published version (`assertEnrolledPublishedCourse`).
- **Certificates (`StudentCertificatesController`):**
  - `GET /api/v1/students/me/certificates`, `POST /api/v1/students/me/certificates/courses/:courseId`, `GET /api/v1/students/me/certificates/:certificateId`, and `GET /api/v1/students/me/certificates/:certificateId/pdf` derive ownership strictly from `@CurrentUser().userId` (`getOwn`, `claim`, `downloadOwn`).
  - Public verification (`GET /api/v1/certificates/verify/:certificateNumber`) exposes minimal non-sensitive verification data only.

---

## 3. Defects & Implementation Backlog

| ID | Severity | Defect | Root Cause | Recommended Fix |
|---|---|---|---|---|
| **CR-01** | **HIGH** | Tutor Learn **View** on an issued certificate redirects to `/tutor/dashboard` | `apps/web/src/app/student/certificates/page.tsx:28` & `[certificateId]/page.tsx:19` hardcode `/student/certificates/...`; no `/tutor/learn/certificates/[certificateId]` route exists | Add `learningPaths(pathname)` links in `certificates/page.tsx` & `[certificateId]/page.tsx`, and create `/tutor/learn/certificates/[certificateId]/page.tsx` |
| **CR-02** | **HIGH** | **View Course Progress** opens global analytics instead of course-specific progress | `ContinueButton` links to `paths.progressHref` without `?courseId=...`, and `AnalyticsProvider` ignores `courseId` query param | Pass `?courseId=${encodeURIComponent(courseId)}` and initialize `AnalyticsProvider` filter state from `useSearchParams().get('courseId')` |
| **CR-03** | **MEDIUM** | `CurriculumPage` (`student/courses/[courseId]/curriculum/page.tsx`) hardcodes `/student/` links | `CurriculumPage` is not wired into `/tutor/learn/courses/[courseId]/curriculum` | Reuse `learningPaths(pathname)` in `CurriculumPage` if Tutor curriculum sub-route is added |

---

## 4. Automated Test & Live Environment Evidence

| Check | Status | Details |
|---|---|---|
| API Certificates & Learning Delivery (`npx.cmd jest src/modules/certificates src/modules/learning-delivery`) | **PASS** | Executed during audit (see command output) |
| Web Unit Tests (`vitest run tests/analytics.test.ts tests/course.test.ts tests/tutor-learn-mode.test.ts tests/progress.test.ts`) | **PASS** | Executed during audit (see command output) |
| Live Production DB / Browser Verification (*Organic Chemistry Class 11*) | **NOT TESTED** | Local `services/api/.env` DB password is invalid (`EDU-DB-CONNECTION-FIX-01`) and no authenticated live browser session was executed |
