# 13 — Tutor, Parent & Admin Integration Map

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Cross-Portal Workflows (Verified Backend Integration)

```mermaid
flowchart LR
    Tutor["Tutor Portal"] -->|Create & Submit Course| Admin["Admin Portal"]
    Admin -->|Publish Course| Student["Student Dashboard & Portal"]
    Tutor -->|Publish Assignment / Exam / Live Class| Student
    Student -->|Submit / Attempt / Attend| Tutor
    Student -->|Progress, Attendance, Assignments, Results| Parent["Parent Portal (Read-Only + Consent)"]
    Admin -->|Enrolments, Oversight, Announcements| Student
```

1. **Course Publish → Student Enrol:** `TutorCoursesController` (`/tutors/me/courses`) → `CourseAdminController` (`POST /admin/courses/:id/publish`) → `AcademicController` (`GET /academic/courses`) → `EnrolmentController` (`POST /enrolments/courses`). **Fully integrated.**
2. **Assignment Create → Student Submit → Tutor Evaluate:** `AssignmentsController` (`POST /assignments`, `/publish`) → `AssignmentsController` (`GET /students/me/assignments`, `POST /assignments/submissions/:id/submit`) → `POST /assignments/submissions/:id/evaluate`. **Fully integrated** (except file upload completion throws `ConflictException` without storage).
3. **Class Schedule → Student Join/Book → Attendance:** `TutorClassesController` → `StudentClassesController` (`/students/me/classes`) → `TutorAttendanceController` → `StudentAttendanceController`. **Integrated** (external meeting URL only; no built-in WebRTC).
4. **Exam → Student Attempt → Result:** `AssessmentsController` (`POST /examinations`, `/publish`) → `POST /examinations/:id/start`, `/submit` → `POST /examination-attempts/:id/publish-result` → `GET /examination-attempts/:id/result`. **Fully integrated.**
5. **Parent Monitoring:** `ParentsController`, `ParentAcademicRecordController`, `ParentAssignmentsController`, `ParentClassesController`, `LearningDeliveryController`, `LearningAnalyticsController` — **Integrated** with server-side `ACTIVE` `StudentGuardianRelationship` + `GuardianPermissionCode` checks. (Parent `/parent/examinations` UI is still `<Unavailable>`).
6. **Admin Oversight:** `AdminStudentsController`, `AdminEnrolmentController`, `AdminClassesController`, `AttendanceController`, `AdminCertificatesController`, `AdminAnnouncementsController`. **Integrated.**
