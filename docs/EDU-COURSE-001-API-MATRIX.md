# EDU-COURSE-001 — API Matrix

## Existing Course & Content Endpoints (`services/api`)

| Method & Route | Controller | Allowed Roles | Purpose | Gap for EDU-COURSE-002+ |
|---|---|---|---|---|
| `GET /api/v1/courses/catalogue` | `LearningContentController` | `@Public()` | Browse published courses (`includeUnpublished: isAdmin`) | Complete |
| `GET /api/v1/courses/:courseId` | `LearningContentController` | `@Public()` | Course detail (metadata guard enforced) | Complete |
| `GET /api/v1/courses/:courseId/versions` | `LearningContentController` | Authenticated | List versions (filtered to `PUBLISHED` for students) | Complete |
| `POST /api/v1/courses/:courseId/versions` | `LearningContentController` | `TUTOR`, `TEACHER`, Admins | Create/clone draft version | Complete |
| `POST /api/v1/courses/:courseId/modules` | `LearningContentController` | `TUTOR`, `TEACHER`, Admins | Create module in draft version | Complete |
| `POST /api/v1/modules/:moduleId/lessons` | `LearningContentController` | `TUTOR`, `TEACHER`, Admins | Create lesson | Complete |
| `POST /api/v1/content/:contentId/submit-review` | `LearningContentController` | `TUTOR`, `TEACHER`, Admins | Submit version/module/lesson/resource for review | Needs `CHANGES_REQUESTED` support |
| `POST /api/v1/content/:contentId/approve` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Approve pending review | **Must block self-approval (`submittedBy === actor.userId`)** |
| `POST /api/v1/content/:contentId/reject` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Reject pending review | Needs separate `request-changes` vs `reject` |
| `POST /api/v1/courses/:courseId/versions/:versionId/publish` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Publish version | **Must require `status === 'APPROVED'`** |
| `POST /api/v1/courses/:courseId/versions/:versionId/archive` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Archive version | Complete |
| `GET /api/v1/content/reviews` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Admin moderation queue | Add pagination & course metadata join |
| `GET /api/v1/content/audit-logs` | `LearningContentController` | `ACADEMIC_MANAGER`, `CONTENT_MANAGER`, Admins | Content audit trail | Complete |
| `POST /api/v1/admin/courses` | `CourseAdminController` | `SUPER_ADMIN`, `PLATFORM_ADMIN` | Admin create course | **Missing tutor self-create `POST /api/v1/tutor/courses` (draft only)** |
| `POST /api/v1/enrolments/courses` | `EnrolmentController` | `STUDENT` | Enrol in published course | Complete |
