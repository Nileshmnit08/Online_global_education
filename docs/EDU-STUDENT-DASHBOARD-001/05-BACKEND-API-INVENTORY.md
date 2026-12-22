# 05 — Backend API Inventory (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Widget → Endpoint → Controller → Service → Repository → DB Map

| Dashboard Widget | Frontend Hook / Call | HTTP Endpoint | Controller & Method | Service & Repository | Prisma / SQL Models |
|---|---|---|---|---|---|
| `PortalShell` / `StudentDashboardHeader` | `useApi(UNREAD_COUNT_PATH)` | `GET /api/v1/students/me/notifications/unread-count` | `StudentNotificationsController.unreadCount` | `NotificationsService` → `NotificationsRepository` | `Notification`, `Announcement` |
| `StudentDashboardHeader` | `useApi('/students/me/dashboard')` | `GET /api/v1/students/me/dashboard` | `StudentsController.getDashboard` | `StudentsService.getDashboard` → `StudentsRepository.getDashboardBasics`, `EnrolmentRepository`, `AcademicRepository` | `users`, `user_profiles`, `student_profiles`, `StudentEnrolment`, `EducationPathway`, `EducationLevel` |
| `AcademicProgressCard` / `EnrolledCoursesCard` | `useLearningCourses()` | `GET /api/v1/learning/courses` | `LearningDeliveryController.listEnrolledCourses` | `LearningDeliveryService` → `LearningDeliveryRepository` | `StudentCourseEnrolment`, `Course`, `CourseVersion`, `CourseModule`, `CourseLesson`, `StudentCourseProgress` |
| `EnrolledCoursesCard` | `useTutors()` | `GET /api/v1/discovery/tutors/search?limit=50` | `PublicTutorDiscoveryController.search` (`@Public()`) | `TutorDiscoveryService` → `TutorDiscoveryRepository` | `TutorProfile`, `TutorPublicProfileSetting`, `TutorSubjectExpertise`, `TutorService` |
| `UpcomingClassesCard` | `useApi('/students/me/classes?tab=upcoming&limit=3&timezone=...')` | `GET /api/v1/students/me/classes` | `StudentClassesController.mine` (`@Roles('STUDENT','TUTOR','TEACHER')`) | `ClassesService.mine` (`PrismaService`) | `LiveClass`, `LiveClassParticipant`, `Course`, `UserProfile` |
| `AssignmentsExamsCard` / `RecentActivityCard` | `useAssignments()` | `GET /api/v1/students/me/assignments` | `AssignmentsController.listStudentAssignments` | `AssignmentsService` → `AssignmentsRepository` | `Assignment`, `AssignmentTarget`, `AssignmentSubmission`, `AssignmentEvaluation` |
| `AssignmentsExamsCard` | `useExaminations()` | `GET /api/v1/students/me/examinations` | `AssessmentsController.listStudentExaminations` | `AssessmentsService` → `AssessmentsRepository` | `Examination`, `ExaminationTarget`, `ExaminationAttempt`, `ExaminationResult` |
| `RecentActivityCard` | `useLearningHistory()` | `GET /api/v1/learning/history` | `LearningDeliveryController.getHistory` | `LearningDeliveryService` → `LearningDeliveryRepository` | `StudentLearningEvent` (limit 50) |
| `RecentActivityCard` | `usePlannerActivity()` | `GET /api/v1/students/me/learning-activity` | `StudyPlannerController.getLearningActivity` | `StudyPlannerService` → `StudyPlannerRepository` | `StudentLearningActivityEvent` (unpaginated) |
| `RecentActivityCard` | `useCourseEnrolments()` | `GET /api/v1/enrolments/me/courses` | `EnrolmentController.getMyCourses` | `EnrolmentService` → `EnrolmentRepository` | `StudentCourseEnrolment`, `Course`, `CourseVersion` |
| `AttendanceSummaryCard` | `useApi('/students/me/attendance?page=1&limit=1')` | `GET /api/v1/students/me/attendance` | `StudentAttendanceController.getMyAttendance` (`@Roles('STUDENT','TUTOR','TEACHER')`) | `AttendanceService.getMyAttendance` (`PrismaService`) | `AttendanceRecord`, `LiveClass`, `Course` |

---

## 2. Backend Query & Pagination Notes

- **Unpaginated Endpoints:** `StudyPlannerController.getLearningActivity` (`findMany` without `take`), `AssignmentsController.listStudentAssignments`, and `AssessmentsController.listStudentExaminations` return full lists without pagination.
- **N+1 Queries:** `LearningDeliveryService.getCourseOutline` and `recalculateAggregates` query `contentRepo.listLessonsByModule(m.id)` per module; `StudentsService.getAcademicContexts` resolves pathway/level names via `Promise.all` per unique ID.
- **Placeholder Fields:** `StudentsService.getDashboard` still returns `learningProgress: { status: 'NOT_INTEGRATED' }`, `attendance: { status: 'NOT_INTEGRATED' }`, and `announcements: []` because real data was later wired to dedicated endpoints.
