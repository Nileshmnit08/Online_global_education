# 09 — Security & RBAC Review (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

---

## 1. Engineering Standards Gate

- `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`: **MISSING**
- `docs/engineering/EDU-ENGINEERING-QA-002.md`: **MISSING**
- `docs/architecture/technical-standards.md` & `docs/adr/0002-api-communication-standards.md`: Present and reviewed.
- **Future Implementation Gate:** **BLOCKED** until the two mandatory engineering/QA standards are restored or formally waived.

---

## 2. Student Identity, Ownership & Isolation Verification

- **Frontend Guard (`PortalGuard portal="student"`):** Redirects unauthenticated users to `/login?next=...` and non-`STUDENT` authenticated users to `homeFor(user.roles)`. Dashboard never sends a `studentId` parameter in `"me"` API URLs.
- **Backend Identity Derivation (Verified):**
  - `StudentsController`, `StudyPlannerController`, `LearningDeliveryController`, `AssignmentsController`, `AssessmentsController`, `StudentClassesController`, `StudentAttendanceController`, `StudentNotificationsController`, `StudentCertificatesController`, and `UsersController` all derive `studentId` exclusively from `@CurrentUser() user.userId` (validated by `JwtStrategy`: `type === 'access'`, active `UserSession`, `accountStatus === 'ACTIVE'`, `payload.sv === user.securityVersion`).
- **Exam Answer-Key & Evaluation Isolation (Verified):**
  - `AssessmentsService.sanitizeAttemptForStudent` strips `questionData` answer keys, `explanation`, `awardedMarks`, `isCorrect`, and `evaluatedAt` until `attempt.resultStatus === 'PUBLISHED' && new Date() > exam.endAt`.
  - `AssignmentsService.sanitizeSubmissionForLearner` filters evaluations to `PUBLISHED` and nulls `privateNotes`.
  - `AttendanceService.getMyAttendance` excludes tutor `notes` from student responses.

---

## 3. Confirmed Security Findings Affecting Student Endpoints

| Severity | Finding | Location |
|---|---|---|
| **HIGH** | **Hardcoded JWT Fallback Secrets** (`'dev-access-secret-change-me'`) if `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` unset | `services/api/src/modules/identity/strategies/jwt.strategy.ts`, `identity.service.ts` |
| **HIGH** | **Client-Trusted `scanStatus`** defaulting to `'CLEAN'` in `completeResourceUpload` | `services/api/src/modules/learning-content/learning-content.service.ts:735-745` |
| **MEDIUM** | **Missing `@Roles('STUDENT')` on Self-Service Student Endpoints** (`StudentsController`, `StudyPlannerController`, `LearningDeliveryController`, `AssignmentsController`, `AssessmentsController`, `StudentNotificationsController`, `StudentCertificatesController`, `EnrolmentController.createEnrolment`). Cross-student IDOR is prevented by `user.userId` scoping, but non-student roles can invoke these routes. | Multiple controllers in `services/api/src/modules/` |
| **MEDIUM** | **Ephemeral `STORAGE_SIGNING_SECRET` Fallback** (`randomBytes(32)`) breaks signed lesson resource URLs across restarts | `services/api/src/modules/learning-content/storage/private-object-storage.adapter.ts` |
| **LOW** | **Unbounded `contentBase64`** in `UploadProfilePhotoDto` | `services/api/src/modules/users/` |
