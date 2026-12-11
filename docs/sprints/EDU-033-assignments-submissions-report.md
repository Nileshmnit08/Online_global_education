# EDU-033 — Assignments, Homework & Student Submission Management Verification Report

**Sprint:** EDU-033  
**Phase:** Phase 6 — Learning & Content  
**Status:** IMPLEMENTED & UNIT/INTEGRATION TESTED (Pending Live PostgreSQL Migration Execution)

---

## 1. Delivered Scope

### A. Database & Schema (`0026_edu033_assignments_submissions.sql` & Prisma)
- Adds `assignments`, `assignment_targets` (`STUDENT`, `ACADEMIC_GROUP`, `CLASS`, `COURSE_ENROLMENT`), `assignment_resources`, `assignment_submissions` (`UNIQUE (assignment_id, student_id, attempt_number)`), `assignment_submission_files`, `assignment_evaluations`, `assignment_revision_requests`, and `assignment_audit_logs`.

### B. Backend `AssignmentsModule` (`services/api/src/modules/assignments/`)
- **Tutor APIs:** `POST/GET /api/v1/assignments`, `GET/PATCH /api/v1/assignments/:assignmentId`, `POST /api/v1/assignments/:assignmentId/publish`, `POST /api/v1/assignments/:assignmentId/cancel`, `GET /api/v1/assignments/:assignmentId/submissions`, `GET /api/v1/assignments/:assignmentId/submissions/:submissionId`, `POST /api/v1/assignments/submissions/:submissionId/evaluate`, `POST /api/v1/assignments/submissions/:submissionId/return`.
- **Student APIs:** `GET /api/v1/students/me/assignments`, `GET /api/v1/students/me/assignments/:assignmentId`, `POST /api/v1/assignments/:assignmentId/start`, `POST /api/v1/assignments/:assignmentId/submissions`, `PATCH /api/v1/assignments/submissions/:submissionId`, `POST /api/v1/assignments/submissions/:submissionId/submit`, `GET /api/v1/assignments/submissions/:submissionId/status`, `POST /api/v1/assignments/submissions/:submissionId/resubmit`.
- **Parent & Upload APIs:** `GET /api/v1/parents/me/children/:studentId/assignments`, `GET /api/v1/parents/me/children/:studentId/assignments/:assignmentId`, `POST /api/v1/assignment-uploads/initiate`, `POST /api/v1/assignment-uploads/complete`.

### C. Business & Security Controls
- **UTC Deadline & Attempt Immutability:** Blocks pre-`startAt` submissions, computes late status server-side in UTC, blocks late submissions when `allowLateSubmission === false`, preserves submitted attempts as immutable, and creates new attempt rows on resubmission.
- **Evaluation Privacy:** Enforces `marksObtained <= maximumMarks`, hides `DRAFT` evaluations from learners/parents, and strips `privateNotes` before returning data to students or parents.
- **File Security:** Presigned private object storage uploads with MIME/extension/size/malware-scan gating (`CLEAN` required) and XSS sanitization on `writtenAnswer` and `submissionComments`.

### D. Frontend Interfaces
- Student Web Workspace: `apps/public-web/src/components/assignments/StudentAssignmentsWorkspace.tsx`
- Tutor Web Grading Console: `apps/public-web/src/components/assignments/TutorAssignmentsConsole.tsx`
- Student Flutter Screens (Written, Handwritten Camera, Audio & Document Attachments): `apps/student-mobile/lib/features/assignments/student_assignments_screens.dart`

## 2. Verification Pending Live Environment
- Applying `infra/database/migrations/0026_edu033_assignments_submissions.sql` against live Supabase/PostgreSQL (`psql`/`docker` unavailable locally).
- End-to-end staging camera/audio/file upload verification across Android, iOS, and Web.
