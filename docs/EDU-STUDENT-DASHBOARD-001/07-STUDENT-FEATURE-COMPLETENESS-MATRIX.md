# 07 — Student Feature Completeness Matrix

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

| # | Feature Area | Status | Evidence (Files, Endpoints, Models, Tests) |
|---|---|---|---|
| 1 | Student welcome & profile summary | **IMPLEMENTED AND VERIFIED** | `StudentDashboardHeader.tsx`, `GET /students/me/dashboard`, `UserProfile`/`StudentProfile`, `e2e/dashboard.spec.ts` |
| 2 | Enrolled courses | **IMPLEMENTED AND VERIFIED** | `EnrolledCoursesCard`, `GET /learning/courses`, `StudentCourseEnrolment`, `tests/studentDashboard.test.ts` + `e2e/dashboard.spec.ts` |
| 3 | Course catalogue / exploration | **IMPLEMENTED AND VERIFIED** | `/student/explore`, `GET /academic/courses`, `POST /enrolments/courses`, `e2e/discovery.spec.ts` |
| 4 | Course progress | **IMPLEMENTED AND VERIFIED** | `AcademicProgressCard`, `EnrolledCoursesCard`, `GET /learning/courses`, `StudentCourseProgress`, `learning-delivery` Jest specs |
| 5 | Continue Learning | **IMPLEMENTED AND VERIFIED** | `/student/courses/[courseId]/learn`, `GET /learning/courses/:id/continue`, `LessonPlayer`, `e2e/lesson-player-seeded.spec.ts` *(not a standalone widget on new dashboard)* |
| 6 | Completed courses | **IMPLEMENTED, NOT VERIFIED** | Derived from `progressPercent === 100` in `learning-delivery` / `/student/courses`; no dedicated completed filter E2E on new dashboard |
| 7 | Pending assignments | **IMPLEMENTED AND VERIFIED** | `AssignmentsExamsCard`, `GET /students/me/assignments`, `Assignment`, `e2e/dashboard.spec.ts` + `assignments.integration.spec.ts` |
| 8 | Assignment submissions | **IMPLEMENTED AND VERIFIED** | `/student/assignments/[id]/submit`, `POST /assignments/:id/submissions`, `AssignmentSubmission`, `assignments.integration.spec.ts` *(file upload completion blocked without storage)* |
| 9 | Upcoming examinations | **IMPLEMENTED AND VERIFIED** | `AssignmentsExamsCard`, `GET /students/me/examinations`, `Examination`, `e2e/dashboard.spec.ts` + `assessments.integration.spec.ts` |
| 10 | Examination history & results | **IMPLEMENTED AND VERIFIED** | `/student/examinations/results`, `GET /examination-attempts/:id/result`, `ExaminationResult`, `student-exposure.spec.ts` |
| 11 | Upcoming live classes | **IMPLEMENTED AND VERIFIED** | `UpcomingClassesCard`, `GET /students/me/classes?tab=upcoming&limit=3`, `LiveClass`, `e2e/dashboard.spec.ts` *(external meeting URL only; no WebRTC)* |
| 12 | Class bookings | **IMPLEMENTED AND VERIFIED** | `/student/classes/book`, `POST /students/me/classes`, `LiveClass`, `classes.db.spec.ts` |
| 13 | Attendance | **IMPLEMENTED AND VERIFIED** | `AttendanceSummaryCard`, `GET /students/me/attendance?page=1&limit=1`, `AttendanceRecord`, `student-attendance.spec.ts` + `e2e/dashboard.spec.ts` |
| 14 | Subject-wise progress | **PARTIALLY IMPLEMENTED** | `AcademicProgressCard` renders subject progress accurately (`subjectRows`), **but card/Details link points to `/student/progress` (404)** |
| 15 | Learning activity / history | **IMPLEMENTED AND VERIFIED** | `RecentActivityCard`, `GET /learning/history` + `/students/me/learning-activity` + `/assignments` + `/enrolments/me/courses`, `e2e/dashboard.spec.ts` |
| 16 | Notifications | **IMPLEMENTED AND VERIFIED** | `NotificationBell` + `StudentDashboardHeader` + `/student/notifications`, `GET /students/me/notifications/unread-count`, `notifications.integration.spec.ts` |
| 17 | Calendar & deadlines | **PARTIALLY IMPLEMENTED** | Deadlines shown in `AssignmentsExamsCard` & `UpcomingClassesCard`; no dedicated student calendar view on dashboard |
| 18 | Student profile | **IMPLEMENTED AND VERIFIED** | `/student/profile`, `GET/PUT /students/me/profile`, `GET/PUT /users/me/profile`, `students.integration.spec.ts` |
| 19 | Learning materials | **IMPLEMENTED AND VERIFIED** | `/student/courses/[id]/materials`, `GET /learning/lessons/:id/resources`, `LearningResource`, `file-access.spec.ts` |
| 20 | Certificates | **IMPLEMENTED AND VERIFIED** | `/student/certificates`, `GET/POST /students/me/certificates*`, `Certificate`, `certificate-rules.spec.ts` |
| 21 | Help / support | **NOT IMPLEMENTED** | No student support ticket module/UI (only static WhatsApp link on public `/contact`) |
